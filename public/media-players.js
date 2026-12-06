/**
 * @fileoverview Unified media player abstraction and multi-source switch.
 * Adapts non-YouTube media sources (HTML5 video, HLS streams, Twitch streams/VODs/clips,
 * Vimeo, VDO.Ninja and Bilibili) to expose the same interface as the YouTube iframe API,
 * allowing synchronized playback, seek, volume, and state management.
 * @module public/media-players
 */

/**
 * Standard playback states matching YouTube iframe API (YT.PlayerState).
 * @readonly
 * @enum {number}
 */
const MEDIA_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 };
/** How long the server gets to say whether an Internet Archive file is for adults (/api/rating). */
const RATING_TIMEOUT_MS = 15000;

/**
 * External player library script CDNs loaded on-demand.
 * @type {Record<string, string>}
 */
const MEDIA_SCRIPTS = {
  hls: 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js',
  mpegts: 'https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.js',
  dash: 'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js',
  twitch: 'https://player.twitch.tv/js/embed/v1.js',
  vimeo: 'https://player.vimeo.com/api/player.js'
};

const mediaScriptLoads = {};

/**
 * An hls.js loader that loads with fetch and sends no Referer, for streams whose servers refuse
 * requests from other sites' pages (NASA+). hls.js's own loader uses XHR, which always sends one.
 */
class NoReferrerLoader {
  constructor() {
    this.stats = { aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } };
    this.controller = null;
  }
  load(context, config, callbacks) {
    const stats = this.stats;
    stats.loading.start = performance.now();
    const controller = this.controller = new AbortController();
    const headers = {};
    if (context.rangeEnd) headers.Range = `bytes=${context.rangeStart || 0}-${context.rangeEnd - 1}`;
    // A request ends once: by timing out, failing or loading. Whatever comes after (the fetch
    // failing because the timeout aborted it, say) is ignored, as is everything after abort().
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
    }, (config && config.timeout) || 20000);
    this.timer = timer;
    fetch(context.url, { referrerPolicy: 'no-referrer', credentials: 'omit', signal: controller.signal, headers })
      .then(res => {
        if (settled || stats.aborted) return null;
        stats.loading.first = Math.max(performance.now(), stats.loading.start);
        if (!res.ok) {
          if (settle()) callbacks.onError({ code: res.status, text: res.statusText }, context, res, stats);
          return null;
        }
        return (context.responseType === 'arraybuffer' ? res.arrayBuffer() : res.text()).then(data => {
          if (!settle()) return;
          stats.loading.end = Math.max(performance.now(), stats.loading.first);
          stats.loaded = stats.total = typeof data === 'string' ? data.length : data.byteLength;
          callbacks.onSuccess({ url: res.url, data, code: res.status }, stats, context, res);
        });
      })
      .catch(err => {
        if (settle()) callbacks.onError({ code: 0, text: err.message }, context, null, stats);
      });
  }
  abort() {
    this.stats.aborted = true;
    clearTimeout(this.timer);
    if (this.controller) this.controller.abort();
  }
  destroy() { this.abort(); }
}

/**
 * Dynamically loads an external media player JavaScript SDK by name.
 * @param {'hls'|'dash'|'mpegts'|'twitch'|'vimeo'} name - Player library key.
 * @returns {Promise<Event>} Resolves when script is loaded.
 */
function loadMediaScript(name) {
  if (!mediaScriptLoads[name]) {
    mediaScriptLoads[name] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = MEDIA_SCRIPTS[name] || name; // a name not in the list is the script's own address
      s.onload = resolve;
      s.onerror = () => { delete mediaScriptLoads[name]; reject(new Error(`Could not load the ${name} player.`)); };
      document.head.appendChild(s);
    });
  }
  return mediaScriptLoads[name];
}

/**
 * Abstract base class for non-YouTube media source player adapters.
 * @class BaseMediaSource
 */
class BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {HTMLElement} opts.container - Parent DOM container element.
   * @param {string} opts.link - Canonical media playback URL.
   * @param {number} opts.start - Initial playback start timestamp in seconds.
   * @param {number} opts.volume - Initial volume level (0-100).
   * @param {boolean} opts.muted - Initial muted state.
   * @param {function(number): void} opts.onDuration - Callback invoked when media duration is determined.
   * @param {function(string): void} opts.onError - Callback invoked on player errors.
   */
  constructor(opts) {
    this.opts = opts;           // { container, link, start, volume, muted, captions, onDuration, onError }
    this.captions = opts.captions !== false;
    this.wantPaused = false;
    this.live = false;
    this.ready = false;
  }
  /** Sets playback rate. @param {number} r */
  setRate(r) {}
  /** Gets playback rate. @returns {number} */
  rate() { return 1; }
  /** Checks if media is a live stream. @returns {boolean} */
  isLive() { return this.live; }
  /**
   * Shows or hides the video's own captions, where the player has any (English when there is a
   * choice). Players without captions ignore it.
   * @param {boolean} on
   */
  setCaptions(on) { this.captions = !!on; }
  /**
   * Reports discovered media duration to host/server.
   * @param {number} seconds - Media duration in seconds.
   */
  reportDuration(seconds) {
    if (seconds > 0 && isFinite(seconds) && !this.reported) {
      this.reported = true;
      this.opts.onDuration(seconds);
    }
  }
}

/**
 * What a radio station shows on the screen while its sound plays: its name, the site it's from,
 * and bars that move while it's playing (still while paused or loading).
 * @class RadioCard
 */
class RadioCard {
  /**
   * @param {Object} opts - The source's options (container, title, thumbnail, link).
   * @param {Object} media - What MediaSources.detect found for the link.
   * @param {HTMLMediaElement} el - The element playing the sound.
   */
  constructor(opts, media, el) {
    const sites = { shoutcast: 'Shoutcast', radiobrowser: 'Radio Browser', somafm: 'SomaFM', internetradio: 'internet-radio.com', rcast: 'rcast.net', rmc: 'Radio Monte Carlo', ondacast: 'OndaCast' };
    let site = sites[media.site] || '';
    if (!site) { try { site = new URL(opts.link).hostname.replace(/^www\./, ''); } catch (e) {} }
    // Spoon Radio's channels stream from a host of their own each (spoonradio<name>.ice.infomaniak.ch).
    if (/^spoonradio[a-z]*\.ice\.infomaniak\.ch$/i.test(site)) site = 'Spoon Radio';
    const name = String(opts.title || '').replace(/\s*\(radio\)\s*$/i, '').trim()
      || (window.MediaSources ? MediaSources.nameFromLink(opts.link) : '') || 'Radio station';
    if (!document.getElementById('fvp-radio-style')) {
      const style = document.createElement('style');
      style.id = 'fvp-radio-style';
      style.textContent = '@keyframes fvpRadioBar{0%,100%{transform:scaleY(0.25)}50%{transform:scaleY(1)}}'
        + '.fvp-radio-bars span{display:inline-block;width:2.2vw;height:9vw;margin:0 0.6vw;border-radius:1vw;background:#4fc3f7;transform-origin:50% 100%;transform:scaleY(0.25)}'
        + '.fvp-radio-bars.on span{animation:fvpRadioBar 1s ease-in-out infinite}';
      document.head.appendChild(style);
    }
    const card = this.el = document.createElement('div');
    Object.assign(card.style, { position: 'absolute', inset: '0', zIndex: '1', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 8%', boxSizing: 'border-box',
      color: '#fff', font: '3vw sans-serif', background: 'radial-gradient(circle at 50% 40%, #1a237e 0%, #0d1033 55%, #000 100%)' });
    if (/^https:\/\//.test(opts.thumbnail || '')) {
      const img = document.createElement('img');
      img.src = opts.thumbnail;
      img.referrerPolicy = 'no-referrer';
      Object.assign(img.style, { maxWidth: '18vw', maxHeight: '18vw', borderRadius: '2vw', marginBottom: '3vw', objectFit: 'contain' });
      img.onerror = () => img.remove();
      card.appendChild(img);
    }
    const bars = this.bars = document.createElement('div');
    bars.className = 'fvp-radio-bars';
    bars.style.marginBottom = '3vw';
    for (let i = 0; i < 5; i++) {
      const b = document.createElement('span');
      b.style.animationDelay = `${(i * 0.17) % 0.8}s`;
      bars.appendChild(b);
    }
    card.appendChild(bars);
    const title = document.createElement('div');
    title.textContent = name;
    Object.assign(title.style, { font: 'bold 5.5vw sans-serif', lineHeight: '1.15', maxHeight: '13vw', overflow: 'hidden', wordBreak: 'break-word' });
    card.appendChild(title);
    // The song the station says it's playing, for the stations that say (see setSong).
    const song = this.song = document.createElement('div');
    Object.assign(song.style, { marginTop: '2vw', font: '3.6vw sans-serif', color: '#fff59d', lineHeight: '1.2',
      maxHeight: '9vw', overflow: 'hidden', wordBreak: 'break-word', display: 'none' });
    card.appendChild(song);
    const sub = this.sub = document.createElement('div');
    Object.assign(sub.style, { marginTop: '2vw', color: '#b3e5fc' });
    card.appendChild(sub);
    this.site = site;
    opts.container.appendChild(card);
    // Playing only with sound to come (HAVE_FUTURE_DATA, as VideoElementSource.state() has it), not while it waits for more.
    const update = () => this.show(!el.paused && el.readyState >= 3, el.paused && el.readyState >= 2);
    ['playing', 'pause', 'waiting', 'stalled', 'canplay', 'loadstart', 'emptied'].forEach(n => el.addEventListener(n, update));
    el.addEventListener('error', () => this.show(false, false, true));
    this.show(false, false);
  }

  show(playing, paused, failed) {
    this.bars.classList.toggle('on', playing);
    const state = failed ? "Couldn't play this station" : playing ? 'Live radio' : paused ? 'Paused' : 'Tuning in...';
    this.sub.textContent = this.site ? `${state}  ·  ${this.site}` : state;
  }

  /** Shows the song the station says it's playing ('' hides it). */
  setSong(text) {
    text = String(text || '').trim();
    this.song.textContent = text ? `♪ ${text}` : '';
    this.song.style.display = text ? 'block' : 'none';
  }

  destroy() { this.el.remove(); }
}

/**
 * Player adapter for direct HTML5 video/audio files (.mp4, .webm, etc.), HLS streams (.m3u8),
 * DASH streams (.mpd) and MPEG-TS streams (VRCDN's .live.ts).
 * @class VideoElementSource
 * @extends {BaseMediaSource}
 */
class VideoElementSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {Object} media - What MediaSources.detect found: type 'file', 'hls', 'dash' or 'mpegts'.
   */
  constructor(opts, media) {
    super(opts);
    // A Tubi or NASA+ page: its HLS stream comes from the server first (see loadStream). A radio
    // station's stream comes from there too, but is sound, played as a file.
    const hls = media.type === 'hls' || (!!media.stream && media.type !== 'radio');
    if (media.type === 'radio') this.live = true;
    // A live MPEG-TS stream has no length or position to seek to, as with a live .m3u8.
    if (media.type === 'mpegts' && media.live) this.live = true;
    const el = this.el = document.createElement('video');
    el.playsInline = true;
    el.autoplay = true;
    el.crossOrigin = null;
    Object.assign(el.style, { width: '100%', height: '100%', objectFit: 'contain', background: '#000' });
    opts.container.appendChild(el);
    this.setVolume(opts.volume);
    this.setMuted(opts.muted);
    // A station is only sound: the screen shows what's on instead of a black picture. Its own
    // picture, if its stream has one, is never shown (the element is hidden, not just covered).
    if (media.type === 'radio') {
      el.style.visibility = 'hidden';
      this.radioCard = new RadioCard(opts, media, el);
    }

    el.addEventListener('loadedmetadata', () => {
      this.ready = true;
      // No length doesn't mean live: a file can just not say how long it is. Only an .m3u8 the
      // browser plays itself (no hls.js stream details to go by) counts as live from that.
      if (el.duration === Infinity && hls && !this.hls) this.live = true;
      this.reportDuration(el.duration);
      this.applyPendingSeek();
      this.wantPaused ? el.pause() : this.tryPlay();
    });
    // A file without a length up front may give one later, and can only seek as far as it has loaded.
    el.addEventListener('durationchange', () => { this.reportDuration(el.duration); this.applyPendingSeek(); });
    el.addEventListener('progress', () => this.applyPendingSeek());
    el.addEventListener('error', () => opts.onError("Couldn't play this video. The link may be wrong, or the site may not allow it here."));
    // Caption tracks can turn up at any point while a stream loads.
    if (el.textTracks && el.textTracks.addEventListener) el.textTracks.addEventListener('addtrack', () => this.applyCaptions());
    this.pendingSeek = opts.start > 0 ? opts.start : null; // a seek waiting until the file can go there

    if (media.stream) {
      this.loadStream(opts, el);
      return;
    }
    // An Internet Archive file is checked first where this viewer's world doesn't allow titles
    // for adults (see MediaSources.needsRating): the server looks its item's rating up.
    if (media.type === 'file' && media.archive && !(opts.allowMature && opts.allowMature())) {
      this.checkRating(opts, () => this.load(opts, media, el, opts.link));
      return;
    }
    this.load(opts, media, el, opts.link);
  }

  /** Asks the server whether this link is for adults (/api/rating), and plays it (`then`) if not. */
  checkRating(opts, then) {
    // A check that stalls (asking, or reading the answer) gives up after RATING_TIMEOUT_MS, and the
    // file doesn't play.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RATING_TIMEOUT_MS);
    const unrated = "Couldn't check this video's rating, so it doesn't play here.";
    fetch(`/api/rating?link=${encodeURIComponent(opts.link)}`, { signal: controller.signal })
      .then(res => res.json().catch(e => { if (e && e.name === 'AbortError') throw e; return {}; }).then(body => {
        if (!res.ok || typeof body.mature !== 'boolean') throw new Error(body.error || unrated);
        return body.mature;
      }))
      .then(mature => {
        if (this.destroyed) return;
        if (mature) this.refuseMature(opts);
        else then();
      })
      .catch(err => { if (!this.destroyed) opts.onError(err && err.name === 'AbortError' ? unrated : err.message); })
      .finally(() => clearTimeout(timer));
  }

  /** This title is for adults, and this viewer's world doesn't allow them: it says so instead. */
  refuseMature(opts) {
    if (this.notice) return;
    const d = this.notice = document.createElement('div');
    d.textContent = MediaSources.MATURE_MESSAGE;
    Object.assign(d.style, { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '0 10%', boxSizing: 'border-box', color: '#ddd', background: '#000', font: '4vw sans-serif' });
    opts.container.appendChild(d);
    opts.onError(MediaSources.MATURE_MESSAGE);
  }

  /**
   * Asks the server for a Tubi or NASA+ page's stream, then plays it as an HLS stream, or for a
   * radio station's stream (`audio`), played as a file that never ends.
   */
  loadStream(opts, el) {
    // A Tubi stream is looked up from this viewer's own device first (Tubi serves only some
    // countries, and the server may be in another), then by the server.
    const media = MediaSources.detect(opts.link);
    if (media && media.type === 'tubi' && typeof opts.deviceStream === 'function') {
      Promise.resolve(opts.deviceStream(opts.link)).catch(() => null).then(found => {
        if (this.destroyed) return;
        if (found && found.url && found.mature && !this.matureAllowed(opts)) this.refuseMature(opts);
        else if (found && found.url) this.load(opts, { type: 'hls' }, el, found.url);
        else this.loadServerStream(opts, el);
      });
      return;
    }
    this.loadServerStream(opts, el);
  }

  /** Whether this viewer's world allows titles for adults (the snippet's mature-links). */
  matureAllowed(opts) {
    return !!(opts.allowMature && opts.allowMature());
  }

  /** The server's lookup of a stream (/api/stream). */
  loadServerStream(opts, el) {
    const media = MediaSources.detect(opts.link);
    fetch(`/api/stream?link=${encodeURIComponent(opts.link)}`)
      .then(res => res.json().catch(() => ({})).then(body => {
        if (!res.ok || !body.url) throw new Error(body.error || "Couldn't find this video's stream.");
        return body;
      }))
      .then(body => {
        if (this.destroyed) return;
        // A Tubi title for adults, where this viewer's world doesn't allow them.
        if (media && media.type === 'tubi' && body.mature !== false && !this.matureAllowed(opts)) {
          this.refuseMature(opts);
          return;
        }
        if (body.live) this.live = true;
        // A radio station's MPEG-TS stream goes through mpegts.js; its other sound plays as a file.
        const type = body.type === 'mpegts' ? 'mpegts' : body.audio ? 'file' : 'hls';
        this.load(opts, { type, live: !!body.live, noReferrer: !!body.noReferrer }, el, body.url);
      })
      .catch(err => {
        if (this.destroyed) return;
        // A station whose stream couldn't be found says so on its card, not "Tuning in...".
        if (this.radioCard) this.radioCard.show(false, false, true);
        opts.onError(err.message);
      });
  }

  /** Starts loading `url` into the video element, as the media's type needs. */
  load(opts, media, el, url) {
    const hls = media.type === 'hls';
    if (media.type === 'mpegts') {
      // Browsers can't play MPEG-TS themselves; mpegts.js feeds it to the video element.
      // A station's card says so too, not "Tuning in...".
      const fail = message => {
        if (this.radioCard) this.radioCard.show(false, false, true);
        opts.onError(message);
      };
      loadMediaScript('mpegts').then(() => {
        if (this.destroyed) return;
        if (!window.mpegts || !mpegts.isSupported()) { fail("This browser can't play this stream."); return; }
        const m = this.mpegts = mpegts.createPlayer({ type: 'mpegts', isLive: !!media.live, url: media.url || url },
          // Live, it starts on the first data rather than waiting to gather some (the stash), so
          // a VRCDN stream starts in a second or two instead of many.
          media.live ? { liveBufferLatencyChasing: true, lazyLoad: false, enableStashBuffer: false } : { lazyLoad: true });
        m.on(mpegts.Events.ERROR, () => fail("Couldn't play this stream. It may be offline, or the site may not allow it here."));
        m.attachMediaElement(el);
        m.load();
      }).catch(err => { if (!this.destroyed) fail(err.message); });
    } else if (media.type === 'dash') {
      loadMediaScript('dash').then(() => {
        if (this.destroyed) return;
        if (!window.dashjs || !dashjs.supportsMediaSource()) { opts.onError("This browser can't play this stream."); return; }
        const d = this.dash = dashjs.MediaPlayer().create();
        d.updateSettings({ debug: { logLevel: dashjs.Debug.LOG_LEVEL_WARNING } });
        d.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => { if (d.isDynamic()) this.live = true; this.applyCaptions(); });
        d.on(dashjs.MediaPlayer.events.TEXT_TRACKS_ADDED, () => this.applyCaptions());
        d.on(dashjs.MediaPlayer.events.ERROR, e => {
          if (this.dashFailed) return; // dash.js reports one failure several times
          const code = e && e.error && e.error.code;
          // Captions that won't parse (TIMED_TEXT_ERROR_ID_PARSE_CODE): the video plays on without them.
          if (code === 33) { console.warn('[MediaSwitch] A DASH caption track could not be read.', e.error.message || ''); return; }
          this.dashFailed = true;
          // A protected (DRM) stream needs a licence this player doesn't have.
          const drm = code >= 100 && code < 120 || /key|licen[cs]e|protection|drm/i.test(String(e && e.error && e.error.message || ''));
          opts.onError(drm ? "This stream is protected (DRM), so it can't play here."
            : "Couldn't play this stream. It may be offline, or the site may not allow it here.");
        });
        d.initialize(el, url, true);
      }).catch(err => { if (!this.destroyed) opts.onError(err.message); });
    } else if (!hls) {
      el.src = url;
    } else {
      // hls.js wherever it runs: some browsers say they "maybe" play HLS themselves and then can't
      // (streams with separate audio, like Tubi's). The browser's own player is the fallback (Safari, iOS).
      loadMediaScript('hls').then(() => {
        if (this.destroyed) return;
        if (!window.Hls || !Hls.isSupported()) { el.src = url; return; }
        const h = this.hls = new Hls(media.noReferrer ? { liveDurationInfinity: true, loader: NoReferrerLoader } : { liveDurationInfinity: true });
        h.on(Hls.Events.LEVEL_LOADED, (e, data) => { if (data.details && data.details.live) this.live = true; });
        h.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => this.applyCaptions());
        h.on(Hls.Events.ERROR, (e, data) => { if (data.fatal) opts.onError("Couldn't play this stream. It may be offline, or the site may not allow it here."); });
        h.loadSource(url);
        h.attachMedia(el);
      }).catch(err => {
        if (this.destroyed) return;
        if (el.canPlayType('application/vnd.apple.mpegurl')) el.src = url;
        else opts.onError(err.message);
      });
    }
  }

  setCaptions(on) {
    super.setCaptions(on);
    this.applyCaptions();
  }

  /**
   * Shows the stream's captions (English when there is a choice) or hides them all, through
   * hls.js or dash.js when they're playing it, and the video element's own text tracks (captions
   * inside the video, as many HLS streams have).
   */
  applyCaptions() {
    if (this.destroyed) return;
    const on = this.captions;
    const english = list => list.findIndex(t => /^en/i.test(String((t && (t.lang || t.language)) || '')));
    try {
      if (this.hls && this.hls.subtitleTracks) {
        const list = this.hls.subtitleTracks;
        this.hls.subtitleDisplay = on;
        if (list.length) this.hls.subtitleTrack = on ? Math.max(0, english(list)) : -1;
      }
      if (this.dash) {
        const list = this.dash.getTracksFor('text') || [];
        this.dash.enableText(on && list.length > 0);
        if (on && list.length) this.dash.setTextTrack(Math.max(0, english(list)));
      }
    } catch (e) {
      console.warn('[Media] Could not change captions:', e);
    }
    // hls.js (when the stream lists subtitles) and dash.js show their pick through the video's
    // tracks themselves; captions inside the video are chosen here, as for a file's own tracks.
    if (this.dash || (this.hls && this.hls.subtitleTracks && this.hls.subtitleTracks.length)) {
      if (!on) Array.from(this.el.textTracks || []).forEach(t => { if (t.mode === 'showing') t.mode = 'hidden'; });
      return;
    }
    const tracks = Array.from(this.el.textTracks || []).filter(t => t.kind === 'captions' || t.kind === 'subtitles');
    const pick = on ? (tracks[Math.max(0, english(tracks))] || null) : null;
    tracks.forEach(t => { t.mode = t === pick ? 'showing' : 'disabled'; });
  }

  /**
   * Attempts playback, gracefully falling back to muted autoplay if browser autoplay policy blocks sound.
   */
  tryPlay() {
    const p = this.el.play();
    // If the browser won't start it with sound, start it muted rather than not at all, and turn
    // the sound on at the first click on the screen (which the browser counts as permission).
    if (p && p.catch) p.catch(err => {
      if (err && err.name === 'NotAllowedError' && !this.el.muted) {
        this.el.muted = true;
        this.el.play().catch(() => {});
        this.autoMuted = true;
        if (!this.unmuteOnClick) {
          this.unmuteOnClick = () => {
            if (this.autoMuted && !this.destroyed) { this.autoMuted = false; this.el.muted = !!this.wantMuted; }
          };
          document.addEventListener('pointerdown', this.unmuteOnClick, true);
          document.addEventListener('click', this.unmuteOnClick, true);
        }
        this.opts.requestClick();
      }
    });
  }

  play() { this.wantPaused = false; if (this.ready) this.tryPlay(); }
  pause() { this.wantPaused = true; if (this.ready) this.el.pause(); }
  seek(t) {
    if (this.live) return;
    this.pendingSeek = Math.max(0, Number(t) || 0);
    if (this.ready) this.applyPendingSeek();
  }

  /** Moves to the waiting seek once the file can go there: within its length, or what has loaded. */
  applyPendingSeek() {
    const el = this.el, t = this.pendingSeek;
    if (!this.ready || this.live || t == null) return;
    if (isFinite(el.duration)) {
      el.currentTime = Math.min(t, el.duration); // past the end goes to the end, as a direct seek would
      this.pendingSeek = null;
      return;
    }
    const s = el.seekable;
    if (s && s.length && t <= s.end(s.length - 1)) { el.currentTime = t; this.pendingSeek = null; }
  }
  time() { return this.ready && this.pendingSeek == null ? this.el.currentTime : (this.pendingSeek || 0); }
  state() {
    const el = this.el;
    if (!this.ready) return MEDIA_STATE.UNSTARTED;
    if (el.ended) return MEDIA_STATE.ENDED;
    if (el.paused) return MEDIA_STATE.PAUSED;
    return el.readyState < 3 ? MEDIA_STATE.BUFFERING : MEDIA_STATE.PLAYING;
  }
  setRate(r) { if (!this.live) this.el.playbackRate = r; }
  rate() { return this.el.playbackRate; }
  setVolume(v) { this.el.volume = Math.max(0, Math.min(1, Number(v) / 100)); }
  setMuted(m) { this.wantMuted = !!m; if (!this.autoMuted) this.el.muted = !!m; }
  destroy() {
    if (this.radioCard) { this.radioCard.destroy(); this.radioCard = null; }
    if (this.notice) { this.notice.remove(); this.notice = null; }
    this.destroyed = true;
    if (this.unmuteOnClick) {
      document.removeEventListener('pointerdown', this.unmuteOnClick, true);
      document.removeEventListener('click', this.unmuteOnClick, true);
    }
    if (this.hls) this.hls.destroy();
    if (this.dash) { try { this.dash.reset(); } catch (e) {} }
    if (this.mpegts) this.mpegts.destroy();
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
    this.el.remove();
  }
}

/**
 * The hosts Twitch must be told about in its `parent` option: the player page's own, plus every
 * page it's framed inside (the 2D fallback outside a world puts it in an iframe on another page).
 * Twitch refuses to play if any ancestor frame's host is missing.
 * @returns {string[]}
 */
function twitchParents() {
  const hosts = [location.hostname];
  const add = url => {
    try { const h = new URL(url).hostname; if (h && !hosts.includes(h)) hosts.push(h); } catch (e) {}
  };
  if (location.ancestorOrigins) Array.from(location.ancestorOrigins).forEach(add);
  else if (window.top !== window && document.referrer) add(document.referrer);
  return hosts;
}

/**
 * What Twitch's autoplay check can see, for the log when a stream won't start: Twitch refuses to
 * autoplay an embed it doesn't think is visible ("style visibility").
 * @returns {string}
 */
function twitchVisibility() {
  const frame = twitchEmbed.div && twitchEmbed.div.querySelector('iframe');
  const parts = [`page ${document.visibilityState}`, `focus ${document.hasFocus()}`, `dpr ${window.devicePixelRatio}`];
  const stage = document.getElementById('stage');
  if (stage) parts.push(`stage transform ${getComputedStyle(stage).transform}`);
  if (frame) {
    const r = frame.getBoundingClientRect();
    parts.push(`embed ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`);
    for (let el = frame; el && el !== document.documentElement; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) < 1 || s.transform !== 'none') {
        parts.push(`hidden by ${el.id || el.tagName} (display ${s.display}, visibility ${s.visibility}, opacity ${s.opacity}, transform ${s.transform})`);
      }
    }
    // Anything drawn over the embed, however small or see-through, makes Twitch count it as not
    // visible, so the corners and the middle are checked.
    const covers = new Set();
    [[r.left + 1, r.top + 1], [r.right - 2, r.top + 1], [r.left + 1, r.bottom - 2], [r.right - 2, r.bottom - 2],
      [r.left + r.width / 2, r.top + r.height / 2]].forEach(([x, y]) => {
      const top = document.elementFromPoint(x, y);
      if (top && top !== frame) covers.add(top.id || top.tagName.toLowerCase());
    });
    if (covers.size) parts.push(`covered by ${Array.from(covers).join(', ')}`);
  }
  return parts.join(', ');
}

/** Logs whether the browser itself counts the embed as visible (IntersectionObserver v2). */
function logTwitchSeen() {
  const frame = twitchEmbed.div && twitchEmbed.div.querySelector('iframe');
  if (!frame || typeof IntersectionObserver !== 'function') return;
  try {
    const io = new IntersectionObserver(entries => {
      const e = entries[entries.length - 1];
      console.log(`[Twitch] the browser says the embed is ${e.isVisible === undefined ? 'of unknown visibility' : e.isVisible ? 'visible' : 'not visible'} (${Math.round(e.intersectionRatio * 100)}% in view)`);
      io.disconnect();
    }, { trackVisibility: true, delay: 100 });
    io.observe(frame);
  } catch (e) {
    console.log('[Twitch] could not ask the browser about visibility:', e.message);
  }
}

/**
 * Where a Twitch player goes: the unscaled layer over the stage (see fit-screen.js), as Twitch
 * won't autoplay inside the stage when it's scaled down (Quest), or `fallback` without one.
 * @param {HTMLElement} fallback
 * @returns {HTMLElement}
 */
function twitchHost(fallback) {
  return document.getElementById('stage-flat') || fallback;
}

/** Twitch's `time` parameter for a VOD start offset, e.g. 1h2m3s. */
function twitchTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m${s % 60}s`;
}

/**
 * The one Twitch embed for the life of the page. Twitch.Player's constructor adds a window
 * 'message' listener that its destroy() never removes, so every `new Twitch.Player` would leak
 * one. It's built once, kept in the page (hidden while something else plays) and re-pointed with
 * setChannel/setVideo, or by reloading its iframe. `owner` is the TwitchSource using it now and
 * `key` its channel or video; `loaded` is what the embed was last pointed at, which differs from
 * `key` until a re-point waiting for the embed to be ready has happened.
 */
const twitchEmbed = { player: null, div: null, ready: false, owner: null, key: '', loaded: '' };

/**
 * Player adapter for live Twitch channels and recorded Twitch VODs.
 *
 * After pause() the embed sits in "Idle", and neither play(), seek() nor setVideo() brings it
 * back; reloading its iframe with autoplay=true does. So whenever playback is asked for, it gets a
 * moment to start, and if it hasn't the iframe is reloaded. A simulated click on the screen is the
 * last resort.
 * @class TwitchSource
 * @extends {BaseMediaSource}
 */
class TwitchSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {Object} media - Detected Twitch media descriptor.
   */
  constructor(opts, media) {
    super(opts);
    this.media = media;
    this.live = !!media.channel;
    this.channel = media.channel || '';
    this.video = media.video ? 'v' + String(media.video).replace(/^v/, '') : '';
    this.key = this.live ? 'c:' + this.channel : 'v:' + this.video;
    this.muted = !!opts.muted;
    this.volume = opts.volume;
    this.playing = false;
    this.pendingSeek = this.live ? 0 : Math.max(0, opts.start || 0);
    this.setPos(this.pendingSeek);
    loadMediaScript('twitch').then(() => {
      if (this.destroyed) return;
      if (!window.Twitch || !Twitch.Player) throw new Error('Could not load the Twitch player.');
      this.attach();
    }).catch(err => { if (!this.destroyed) opts.onError(err.message); });
  }

  /** True while this source is the one using the shared embed. */
  mine() { return !this.destroyed && twitchEmbed.owner === this; }
  get p() { return twitchEmbed.player; }

  /** Builds the shared embed, or points it at this source's channel or video. */
  attach() {
    const e = twitchEmbed;
    e.owner = this;
    if (!e.div) {
      e.div = document.createElement('div');
      e.div.id = 'twitch-embed';
      // The layer it's on lets clicks through, so the embed takes them back.
      Object.assign(e.div.style, { width: '100%', height: '100%', background: '#000', pointerEvents: 'auto' });
    }
    // Moving an iframe reloads it, so it's only moved if the container has changed.
    const host = twitchHost(this.opts.container);
    if (e.div.parentNode !== host) host.appendChild(e.div);
    e.div.style.display = '';
    if (!e.player) {
      const o = {
        // Muted: Twitch refuses to autoplay with sound until it has seen the embed on screen,
        // which in a world's browser is never in time for the first load. The sound is turned on
        // once it plays (applyAudio).
        width: '100%', height: '100%', autoplay: true, muted: true, parent: twitchParents()
      };
      if (this.live) o.channel = this.channel; else o.video = this.video;
      if (this.pendingSeek > 0) o.time = twitchTime(this.pendingSeek);
      e.key = e.loaded = this.key;
      e.player = new Twitch.Player(e.div.id, o);
      this.listen(e.player);
      this.ensurePlaying(6000); // a new embed takes a few seconds to load
      return;
    }
    e.key = this.key;
    // An embed still loading (another source's) is re-pointed in onReady instead.
    if (!e.ready) {
      if (!this.wantPaused) this.ensurePlaying(6000);
      return;
    }
    if (e.loaded !== this.key) this.repoint();
    else if (!this.live) {
      // The same VOD again: start where this play asks (even 0), not where the embed was left.
      this.seekOnPlay = true;
      try { e.player.seek(this.pendingSeek); } catch (err) {}
    }
    this.ready = true;
    this.applyAudio();
    if (this.wantPaused) { try { e.player.pause(); } catch (err) {} return; }
    try { e.player.play(); } catch (err) {}
    this.ensurePlaying();
  }

  /** Points the embed at this source's channel or video, and notes that it was. */
  repoint() {
    const e = twitchEmbed;
    try { this.live ? e.player.setChannel(this.channel) : e.player.setVideo(this.video); } catch (err) {
      console.log('[Twitch] re-point failed', err);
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
    // isPaused() can say "playing" while Twitch is still waiting for a click, so these events
    // are what count as playing.
    p.addEventListener(T.PLAYING, () => { const s = owner(); if (s) s.onPlaying(); });
    p.addEventListener(T.PAUSE, () => { const s = owner(); if (s) s.setPlaying(false); });
    if (T.ENDED) p.addEventListener(T.ENDED, () => { const s = owner(); if (s) { s.setPlaying(false); s.ended = true; } });
    if (T.OFFLINE) p.addEventListener(T.OFFLINE, () => {
      const s = owner();
      // A notice: Twitch's own player says so too, and plays it if the channel comes back (ONLINE).
      if (s && s.live) { s.offline = true; s.opts.onError(`${s.channel} isn't live on Twitch right now.`, true); }
    });
    if (T.ONLINE) p.addEventListener(T.ONLINE, () => { const s = owner(); if (s) s.offline = false; });
  }

  onReady() {
    // It may have been loading something else when this source took it over.
    if (twitchEmbed.loaded !== this.key) this.repoint();
    this.ready = true;
    this.applyAudio();
    if (this.wantPaused) { try { this.p.pause(); } catch (e) {} return; }
    try { this.p.play(); } catch (e) {}
  }

  onPlaying() {
    this.setPlaying(true);
    this.applyAudio();
    this.ended = false;
    this.offline = false;
    if (!this.live) {
      try { this.reportDuration(this.p.getDuration()); } catch (e) {}
      // setVideo() takes only an id, so a start offset is a seek once the video is running.
      if (this.pendingSeek > 0 || this.seekOnPlay) {
        const t = this.pendingSeek;
        this.pendingSeek = 0;
        this.seekOnPlay = false;
        try { if (Math.abs(this.p.getCurrentTime() - t) > 2) this.p.seek(t); } catch (e) {}
        this.setPos(t);
      }
    }
    if (this.wantPaused) { try { this.p.pause(); } catch (e) {} }
  }

  // getCurrentTime() reports ~0 for VODs in some embed builds even while playing, so the position
  // is also counted here.
  setPos(t) { this.posBase = Math.max(0, t || 0); this.posAt = performance.now(); }
  setPlaying(on) {
    if (on === this.playing) return;
    if (!on) this.posBase = this.localTime();
    this.posAt = performance.now();
    this.playing = on;
  }
  localTime() { return this.posBase + (this.playing ? (performance.now() - this.posAt) / 1000 : 0); }

  /** The volume, and sound on or off; it stays off until the stream plays (see attach). */
  applyAudio() {
    if (!this.p) return;
    try {
      this.p.setVolume(Math.max(0, Math.min(1, Number(this.volume) / 100)));
      this.p.setMuted(this.muted || !this.playing);
    } catch (e) {}
  }

  /**
   * Reloads the embed's iframe pointed at this source, playing from `startAt`. Unlike a new
   * Twitch.Player it adds no listener, and it's the one thing that wakes an Idle embed.
   */
  reloadIframe(startAt) {
    const frame = twitchEmbed.div && twitchEmbed.div.querySelector('iframe');
    if (!frame || !frame.src) return false;
    let url;
    try { url = new URL(frame.src); } catch (e) { return false; }
    if (this.live) {
      url.searchParams.set('channel', this.channel);
      url.searchParams.delete('video');
      url.searchParams.delete('time');
    } else {
      url.searchParams.set('video', this.video);
      url.searchParams.delete('channel');
      if (startAt > 0) url.searchParams.set('time', twitchTime(startAt)); else url.searchParams.delete('time');
      this.pendingSeek = startAt;
    }
    url.searchParams.set('autoplay', 'true');
    url.searchParams.set('muted', 'true'); // the sound comes on once it plays, as in attach()
    url.searchParams.delete('parent');
    twitchParents().forEach(h => url.searchParams.append('parent', h));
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
    if (this.kick) return; // already watching
    this.step = 0;
    this.check(ms);
  }
  check(ms) {
    this.kick = setTimeout(() => {
      this.kick = null;
      if (!this.mine() || this.wantPaused || !this.p || this.offline || this.ended) return;
      const step = this.step++;
      if (step > 8) return;
      let paused = true, muted = false;
      try { paused = this.p.isPaused(); muted = this.p.getMuted(); } catch (e) {}
      if (this.playing && !paused) {
        this.pendingSeek = 0;
        if (this.muted || !muted) return; // playing as it should
        // It started muted (the browser wouldn't allow sound): unmute it, then check that didn't
        // stop it.
        console.log('[Twitch] playing muted, unmuting');
        try { this.p.setMuted(false); } catch (e) {}
        this.unmuted = (this.unmuted || 0) + 1;
        if (this.unmuted <= 3) this.check(2500);
        return;
      }
      if (!this.reloaded) {
        this.reloaded = true;
        console.log('[Twitch] not playing yet, reloading the embed. ' + twitchVisibility());
        logTwitchSeen();
        // A VOD can take a while to start after a reload (an ad first), so it's given time
        // before the screen is clicked.
        if (this.reloadIframe(this.live ? 0 : (this.pendingSeek || this.time()))) { this.check(10000); return; }
      }
      if ((this.clicks || 0) < 2) {
        this.clicks = (this.clicks || 0) + 1;
        console.log('[Twitch] still not playing, clicking the screen');
        try { this.p.play(); } catch (e) {}
        this.opts.requestClick();
        this.check(3000);
      }
    }, ms);
  }

  play() {
    this.wantPaused = false;
    if (!this.mine() || !this.p) return;
    if (this.playing) return;
    try { this.p.play(); } catch (e) {}
    // A new play after a pause gets its own reload, since the pause left the embed Idle.
    this.reloaded = false;
    this.ensurePlaying();
  }
  pause() {
    this.wantPaused = true;
    clearTimeout(this.kick); this.kick = null;
    if (this.mine() && this.p) { try { this.p.pause(); } catch (e) {} }
  }
  seek(t) {
    if (this.live) return;
    t = Math.max(0, t);
    this.setPos(t);
    // Kept until the video is seen playing, so an iframe reload (or the PLAYING after an Idle
    // embed wakes) goes to the asked-for place rather than where the embed last was.
    this.pendingSeek = t;
    if (!this.ready || !this.mine()) return;
    try { this.p.seek(t); } catch (e) {}
    // A seek on an Idle embed does nothing either, so a seek while playing is checked too.
    if (!this.wantPaused) this.ensurePlaying();
  }
  time() {
    if (this.pendingSeek > 0 && !this.playing) return this.pendingSeek;
    let real = 0;
    try { if (this.ready && this.mine()) real = this.p.getCurrentTime() || 0; } catch (e) {}
    if (real > 1) { this.posBase = real; this.posAt = performance.now(); return real; }
    return this.localTime();
  }
  state() {
    if (!this.ready || !this.mine()) return MEDIA_STATE.UNSTARTED;
    try {
      if (this.ended || (this.p.getEnded && this.p.getEnded())) return MEDIA_STATE.ENDED;
      if (this.playing) return MEDIA_STATE.PLAYING;
      // Asked to play but not started yet (or being revived): buffering, so the sync code
      // doesn't keep calling play().
      if (!this.wantPaused && this.kick) return MEDIA_STATE.BUFFERING;
      return this.p.isPaused() ? MEDIA_STATE.PAUSED : MEDIA_STATE.PLAYING;
    } catch (e) { return MEDIA_STATE.UNSTARTED; }
  }
  setVolume(v) {
    this.volume = v;
    if (this.mine() && this.p) { try { this.p.setVolume(Math.max(0, Math.min(1, Number(v) / 100))); } catch (e) {} }
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.mine() && this.p) { try { this.p.setMuted(this.muted || !this.playing); } catch (e) {} }
  }
  destroy() {
    const owned = this.mine();
    this.destroyed = true;
    clearTimeout(this.kick); this.kick = null;
    if (!owned) return;
    // The embed is kept for the next Twitch link (see twitchEmbed); it's only silenced and hidden.
    twitchEmbed.owner = null;
    try { this.p.pause(); } catch (e) {}
    if (twitchEmbed.div) twitchEmbed.div.style.display = 'none';
  }
}

/**
 * Player adapter for Twitch clips embedded via iframe.
 * @class TwitchClipSource
 * @extends {BaseMediaSource}
 */
class TwitchClipSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {Object} media - Detected clip descriptor with slug.
   */
  constructor(opts, media) {
    super(opts);
    this.live = true; // nothing to sync
    this.clip = media.clip;
    this.muted = !!opts.muted;
    this.startedAt = performance.now();
    this.load();
  }
  load() {
    if (this.frame) this.frame.remove();
    const f = this.frame = document.createElement('iframe');
    f.src = `https://clips.twitch.tv/embed?clip=${encodeURIComponent(this.clip)}&${twitchParents().map(h => `parent=${encodeURIComponent(h)}`).join('&')}&autoplay=true&muted=${this.muted}`;
    f.allow = 'autoplay; fullscreen';
    Object.assign(f.style, { width: '100%', height: '100%', border: '0', display: 'block', background: '#000', pointerEvents: 'auto' });
    twitchHost(this.opts.container).appendChild(f);
    this.ready = true;
  }
  play() { this.wantPaused = false; }
  pause() { this.wantPaused = true; }
  seek() {}
  time() { return (performance.now() - this.startedAt) / 1000; }
  state() { return MEDIA_STATE.PLAYING; }
  setVolume() {}
  setMuted(m) {
    if (!!m === this.muted) return;
    this.muted = !!m;
    if (!this.toldMute) {
      this.toldMute = true;
      this.opts.onError("Twitch clips can't be muted or turned down here.", true); // a notice: it plays on
    }
  }
  destroy() {
    this.destroyed = true;
    if (this.frame) this.frame.remove();
  }
}

/**
 * Player adapter for VDO.Ninja streams embedded via iframe.
 * @class VdoNinjaSource
 * @extends {BaseMediaSource}
 */
class VdoNinjaSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   */
  constructor(opts) {
    super(opts);
    this.live = true;
    this.muted = !!opts.muted;
    this.volume = opts.volume;
    this.startedAt = performance.now();
    const f = this.frame = document.createElement('iframe');
    f.src = VdoNinjaSource.embedLink(opts.link);
    // No fullscreen: on an in-world screen it leaves the player blank until the space is rejoined.
    f.allow = 'autoplay';
    f.allowFullscreen = false;
    Object.assign(f.style, { width: '100%', height: '100%', border: '0' });
    f.addEventListener('load', () => {
      this.ready = true;
      this.sendSettings();
      // Browsers may hold its sound back until the page is clicked, so click it once.
      this.kick = setTimeout(() => { if (!this.destroyed) opts.requestClick(); }, 4000);
    });
    opts.container.appendChild(f);
  }

  /**
   * Adds nocontrols and cleanoutput to a VDO.Ninja link, unless it already has them.
   * cleanoutput also turns off VDO.Ninja's right-click menu, which the click that unlocks
   * the sound opened on Quest (it arrives there as a long press).
   * @param {string} link - Base VDO.Ninja link.
   * @returns {string} Embed URL.
   */
  static embedLink(link) {
    link = String(link);
    const hash = link.indexOf('#');
    let base = hash < 0 ? link : link.slice(0, hash);
    const tail = hash < 0 ? '' : link.slice(hash);
    const has = (...names) => names.some(n => new RegExp(`[?&]${n}(=|&|$)`).test(base));
    const add = name => { base += (base.includes('?') ? '&' : '?') + name; };
    if (!has('nocontrols')) add('nocontrols');
    if (!has('cleanoutput', 'clean', 'cleanish')) add('cleanoutput');
    return base + tail;
  }

  /**
   * Dispatches a message to the VDO.Ninja iframe window via postMessage.
   * @param {Object} msg - Command message.
   */
  post(msg) {
    try { this.frame.contentWindow.postMessage(msg, '*'); } catch (e) {}
  }

  sendSettings() {
    this.post({ volume: Math.max(0, Math.min(1, Number(this.volume) / 100)) });
    this.post({ mute: this.muted });
  }
  play() { this.wantPaused = false; }
  pause() { this.wantPaused = true; }
  seek() {}
  time() { return (performance.now() - this.startedAt) / 1000; }
  state() { return this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING; }
  setVolume(v) { this.volume = v; if (this.ready) this.post({ volume: Math.max(0, Math.min(1, Number(v) / 100)) }); }
  setMuted(m) { this.muted = !!m; if (this.ready) this.post({ mute: this.muted }); }
  destroy() {
    this.destroyed = true;
    clearTimeout(this.kick);
    this.frame.remove();
  }
}

/** What screen.sdq.st says when a room has nobody sharing into it (it has no room until someone does). */
const ROOM_GONE = /room does not exist/i;
/** How long after a screen share stops the player joins its room again, to hear of the next share. */
const SDQ_REJOIN_MS = 3000;

/**
 * Player adapter for a screen shared through screen.sdq.st, a mediasoup (WebRTC) server. It joins
 * the room as a watcher, as that site's own watch page does, with the site's copies of
 * mediasoup-client and socket.io, and plays what is shared in a video element of its own, so the
 * volume and mute work. It stays in the room while nobody is sharing and shows the screen when
 * someone starts, and joins again if the connection drops.
 * @class SdqSource
 * @extends {BaseMediaSource}
 */
class SdqSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {Object} media - What MediaSources.detect found: { type: 'sdq', room, origin }.
   */
  constructor(opts, media) {
    super(opts);
    this.live = true;
    this.room = media.room;
    this.origin = media.origin;
    this.startedAt = performance.now();
    const box = this.box = document.createElement('div');
    Object.assign(box.style, { position: 'relative', width: '100%', height: '100%', background: '#000' });
    const el = this.el = document.createElement('video');
    el.playsInline = true;
    // No autoplay: new tracks only play through tryPlay, so a paused screen stays paused.
    Object.assign(el.style, { width: '100%', height: '100%', objectFit: 'contain', background: '#000' });
    const note = this.note = document.createElement('div');
    Object.assign(note.style, { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '0 10%', boxSizing: 'border-box', color: '#ddd', background: '#000', font: '4vw sans-serif' });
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
    this.note.textContent = text || '';
    this.note.style.display = text ? 'flex' : 'none';
  }

  /** Joins the room and plays whatever is shared in it, now or later. */
  async connect() {
    if (this.destroyed) return;
    this.leave();
    const run = this.run = { consumers: {}, busy: {}, closed: {} };
    const stale = () => this.destroyed || this.run !== run;
    try {
      await Promise.all([loadMediaScript(`${this.origin}/js/mediasoup-client.min.js`), loadMediaScript(`${this.origin}/socket.io/socket.io.js`)]);
      if (stale()) return;
      if (!window.io || !window.mediasoupClient) throw new Error('the site\'s player did not load');
      const socket = run.socket = window.io(this.origin, { reconnection: false });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('no answer from the server')), 15000);
        socket.on('message', m => { if (m && m.type === 'welcome') { clearTimeout(timer); resolve(); } });
        ['connect_error', 'error'].forEach(name => socket.on(name, e => { clearTimeout(timer); reject(e instanceof Error ? e : new Error(String(e))); }));
      });
      if (stale()) return;
      socket.on('disconnect', () => this.retry(run, 'the connection dropped'));
      const request = (type, data) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${type} got no answer`)), 15000);
        socket.emit(type, data, (err, answer) => { clearTimeout(timer); err ? reject(err instanceof Error ? err : new Error(String(err))) : resolve(answer); });
      });
      await request('connectRoom', { room: this.room });
      const device = new window.mediasoupClient.Device();
      await device.load({ routerRtpCapabilities: await request('getRouterRtpCapabilities', {}) });
      const transport = run.transport = device.createRecvTransport(await request('createConsumerTransport', {}));
      if (stale()) return this.leave(run);
      transport.on('connect', ({ dtlsParameters }, done, fail) => { request('connectConsumerTransport', { dtlsParameters }).then(done, fail); });
      transport.on('connectionstatechange', state => { if (state === 'failed' || state === 'disconnected') this.retry(run, `the stream's connection ${state}`); });
      // Takes the room's video or sound if someone is sharing it. The server answers without a
      // producer (or with an error) while nobody is.
      const consume = async kind => {
        if (stale() || run.busy[kind] || run.consumers[kind]) return;
        run.busy[kind] = true;
        run.closed[kind] = false; // set if the sharing stops while this is under way
        let consumer = null;
        const drop = () => {
          try { if (consumer) consumer.close(); } catch (e) {}
          if (consumer && run.consumers[kind] === consumer) { delete run.consumers[kind]; this.showTracks(run); }
        };
        try {
          // The room is gone (the sharer stopped and the server closed it): a sharer starting again
          // makes a new room, which this connection isn't in and hears nothing from, so it joins again.
          const data = await request('consume', { rtpCapabilities: device.rtpCapabilities, kind }).catch(e => {
            if (ROOM_GONE.test(String(e && e.message || e))) this.retry(run, String(e && e.message || e));
            return null;
          });
          if (stale() || !data || !data.producerId) return;
          consumer = await transport.consume({ id: data.id, producerId: data.producerId, kind: data.kind, rtpParameters: data.rtpParameters });
          // Stopped while it was being taken: there's nothing to play, and the next start asks again.
          if (stale() || run.closed[kind]) { drop(); return; }
          run.consumers[kind] = consumer;
          console.log(`[Screen share] ${this.room}: ${kind} started`);
          this.showTracks(run);
          // The server holds video back until it's asked for (sound comes straight away).
          if (kind === 'video') await request('resume', { kind });
        } catch (e) {
          // Not left half taken (video the server never started sending), so it's asked for again.
          drop();
          console.log(`[Screen share] ${this.room}: could not take the ${kind}:`, e && e.message || e);
        } finally {
          run.busy[kind] = false;
        }
      };
      socket.on('newProducer', m => { if (m && m.kind) { clearTimeout(run.rejoin); consume(m.kind); } });
      socket.on('producerClosed', m => {
        const kind = m && m.kind;
        if (kind && run.busy[kind]) run.closed[kind] = true;
        if (!kind || !run.consumers[kind]) return;
        try { run.consumers[kind].close(); } catch (e) {}
        delete run.consumers[kind];
        console.log(`[Screen share] ${this.room}: ${kind} stopped`);
        this.showTracks(run);
        // Nothing left: the sharer may have stopped for good, and the server then closes the room,
        // so this connection would never hear of a new share. A fresh join a moment later waits
        // for one (retry), as Reload would. A share that comes back meanwhile cancels it.
        clearTimeout(run.rejoin);
        if (!Object.keys(run.consumers).length) {
          run.rejoin = setTimeout(() => {
            if (!stale() && !Object.keys(run.consumers).length) this.retry(run, 'room does not exist (the sharing stopped)');
          }, SDQ_REJOIN_MS);
        }
      });
      this.ready = true;
      this.saidWaiting = false;
      this.showTracks(run);
      await consume('video');
      await consume('audio');
      if (stale()) return; // left meanwhile: nothing would stop a poll started now
      // In case the server's word that sharing has started doesn't arrive.
      run.poll = setInterval(() => { consume('video'); consume('audio'); }, 10000);
    } catch (e) {
      this.retry(run, e && e.message || String(e));
    }
  }

  /** Plays the tracks this run has, or says the room is waiting when it has no picture. */
  showTracks(run) {
    if (this.destroyed || this.run !== run) return;
    const tracks = Object.values(run.consumers).map(c => c.track).filter(Boolean);
    this.el.srcObject = tracks.length ? new MediaStream(tracks) : null;
    this.showNote(run.consumers.video ? '' : `Waiting for ${this.room} to start sharing...`);
    if (tracks.length && !this.wantPaused) this.tryPlay();
  }

  /** Leaves the room and joins again in a few seconds. */
  retry(run, why) {
    if (this.destroyed || this.run !== run) return;
    // The server has no room until someone shares into it, so that's waiting, not a fault.
    const waiting = ROOM_GONE.test(String(why));
    if (!waiting || !this.saidWaiting) console.log(`[Screen share] ${this.room}: ${waiting ? 'nobody is sharing yet, checking every 5s' : why + ', joining again in 5s'}`);
    this.saidWaiting = waiting;
    this.leave();
    this.showNote(waiting ? `Waiting for ${this.room} to start sharing...` : `Connecting to ${this.room}...`);
    this.retryTimer = setTimeout(() => this.connect(), 5000);
  }

  /** Closes this run's (or the current run's) connection. */
  leave(run = this.run) {
    if (!run) return;
    // Only the current run's leaving cancels a retry: an old run's must not stop a newer one's.
    if (this.run === run) { clearTimeout(this.retryTimer); this.run = null; this.el.srcObject = null; }
    clearInterval(run.poll);
    clearTimeout(run.rejoin);
    Object.values(run.consumers).forEach(c => { try { c.close(); } catch (e) {} });
    run.consumers = {};
    try { if (run.transport) run.transport.close(); } catch (e) {}
    try { if (run.socket) run.socket.close(); } catch (e) {}
  }

  /** Plays, muted if the browser won't start it with sound (see VideoElementSource.tryPlay). */
  tryPlay() {
    const p = this.el.play();
    if (p && p.catch) p.catch(err => {
      if (this.destroyed || !err || err.name !== 'NotAllowedError' || this.el.muted) return;
      this.el.muted = true;
      this.el.play().catch(() => {});
      this.autoMuted = true;
      if (!this.unmuteOnClick) {
        this.unmuteOnClick = () => {
          if (this.autoMuted && !this.destroyed) { this.autoMuted = false; this.el.muted = !!this.wantMuted; }
        };
        document.addEventListener('pointerdown', this.unmuteOnClick, true);
        document.addEventListener('click', this.unmuteOnClick, true);
      }
      this.opts.requestClick();
    });
  }

  play() { this.wantPaused = false; if (this.el.srcObject) this.tryPlay(); }
  pause() { this.wantPaused = true; this.el.pause(); }
  seek() {}
  time() { return (performance.now() - this.startedAt) / 1000; }
  state() { return this.wantPaused ? MEDIA_STATE.PAUSED : this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING; }
  setVolume(v) { this.el.volume = Math.max(0, Math.min(1, Number(v) / 100)); }
  setMuted(m) { this.wantMuted = !!m; if (!this.autoMuted) this.el.muted = !!m; }
  destroy() {
    this.destroyed = true;
    if (this.unmuteOnClick) {
      document.removeEventListener('pointerdown', this.unmuteOnClick, true);
      document.removeEventListener('click', this.unmuteOnClick, true);
    }
    clearTimeout(this.retryTimer); // a retry waiting with no run to leave
    this.leave();
    this.box.remove();
  }
}

/**
 * Player adapter for a Bilibili video, in Bilibili's own embed player (player.bilibili.com), in a
 * frame on this page: on the 2D page, and in a world when Bilibili's page couldn't be the screen
 * itself (in a world it normally is, run by a script on it: see native-video.js PageVideo). In a
 * frame, the player takes no commands from the page around it, only where to start (t=) and whether to start
 * muted, in its address. So this keeps the video's time itself: pausing takes the embed away and
 * shows the video's picture, and playing, seeking and muting load it again at the time it should
 * be at. Its sound can't be turned down, only muted (volume 0 mutes it). A cover over it keeps a
 * click from pausing the video on one screen only.
 * @class BilibiliSource
 * @extends {BaseMediaSource}
 */
class BilibiliSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {Object} media - The detected video: its BV (or av) id and part.
   */
  constructor(opts, media) {
    super(opts);
    this.media = media;
    this.muted = !!opts.muted;
    this.volume = Number(opts.volume);
    this.t = Math.max(0, Number(opts.start) || 0);
    this.tAt = performance.now();
    this.running = false; // whether the time moves: the embed is there and playing
    const box = this.box = document.createElement('div');
    Object.assign(box.style, { position: 'relative', width: '100%', height: '100%', background: '#000', overflow: 'hidden' });
    if (opts.thumbnail) {
      // Bilibili's picture server refuses pictures asked for from other sites' pages.
      const img = this.picture = document.createElement('img');
      img.referrerPolicy = 'no-referrer';
      img.src = opts.thumbnail.replace(/@\d+w_\d+h\.jpg$/, '');
      Object.assign(img.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'contain' });
      box.appendChild(img);
    }
    // A phone gets Bilibili's mobile player, which waits for a tap to start (and from the start):
    // that's left to the viewer there, so the cover is left off.
    const ua = navigator.userAgent || '';
    const cover = this.cover = document.createElement('div');
    if (!(/AppleWebKit.*Mobile/.test(ua) && !/Domono/.test(ua))) {
      Object.assign(cover.style, { position: 'absolute', inset: '0', zIndex: '2' });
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
    return `https://player.bilibili.com/player.html?${key}&p=${this.media.part || 1}&t=${Math.max(0, at).toFixed(1)}`
      + `&autoplay=1&danmaku=0&high_quality=1&muted=${muted ? 1 : 0}`;
  }

  /** (Re)loads the embed, playing from `at`. */
  load(at) {
    this.unload();
    const f = this.frame = document.createElement('iframe');
    f.src = this.embedLink(at);
    // No fullscreen: on an in-world screen it leaves the player blank until the space is rejoined.
    f.allow = 'autoplay';
    f.allowFullscreen = false;
    Object.assign(f.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', zIndex: '1' });
    this.box.insertBefore(f, this.cover.parentNode ? this.cover : null);
    this.t = Math.max(0, at);
    this.tAt = performance.now();
    this.running = true;
  }

  unload() {
    if (this.frame) { this.frame.remove(); this.frame = null; }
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
    // Paused, a seek only moves where it will start, so even a small one (karaoke's 0.25 s nudge) counts.
    if (!this.frame) { this.t = t; this.tAt = performance.now(); return; }
    // Playing, each seek reloads the embed, so one to about where it is already is left alone.
    if (Math.abs(t - this.time()) < 1.5) return;
    if (this.frame) this.load(t);
    else { this.t = t; this.tAt = performance.now(); }
  }
  time() { return this.running ? this.t + (performance.now() - this.tAt) / 1000 : this.t; }
  state() { return this.frame ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED; }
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
}

/**
 * Player adapter for Vimeo videos using the Vimeo SDK.
 * @class VimeoSource
 * @extends {BaseMediaSource}
 */
class VimeoSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {Object} media - Detected Vimeo video descriptor with ID and optional hash.
   */
  constructor(opts, media) {
    super(opts);
    this.div = document.createElement('div');
    Object.assign(this.div.style, { width: '100%', height: '100%' });
    opts.container.appendChild(this.div);
    this.t = opts.start || 0;
    this.tAt = performance.now();
    this.playing = false;
    this.r = 1;
    loadMediaScript('vimeo').then(() => {
      if (this.destroyed) return;
      const url = `https://player.vimeo.com/video/${media.id}${media.hash ? '?h=' + encodeURIComponent(media.hash) : ''}`;
      const p = this.p = new Vimeo.Player(this.div, { url, autoplay: true, controls: false, muted: !!opts.muted, dnt: true, title: false, byline: false, portrait: false });
      p.on('loaded', () => {
        this.ready = true;
        const iframe = this.div.querySelector('iframe');
        if (iframe) Object.assign(iframe.style, { width: '100%', height: '100%' });
        this.setVolume(opts.volume);
        if (this.t > 0) p.setCurrentTime(this.t).catch(() => {});
        (this.wantPaused ? p.pause() : p.play()).catch(() => {});
        p.getDuration().then(d => this.reportDuration(d)).catch(() => {});
        this.applyCaptions();
      });
      p.on('timeupdate', d => { this.t = d.seconds; this.tAt = performance.now(); });
      p.on('playing', () => { this.playing = true; this.tAt = performance.now(); });
      p.on('pause', () => { this.playing = false; });
      p.on('ended', () => { this.playing = false; this.ended = true; });
      p.on('error', e => opts.onError(`Vimeo: ${(e && e.message) || "couldn't play this video."}`));
    }).catch(err => opts.onError(err.message));
  }
  play() { this.wantPaused = false; if (this.ready) this.p.play().catch(() => {}); }
  pause() { this.wantPaused = true; if (this.ready) this.p.pause().catch(() => {}); }
  seek(t) {
    this.t = Math.max(0, t);
    this.tAt = performance.now();
    this.ended = false;
    if (this.ready) this.p.setCurrentTime(this.t).catch(() => {});
  }
  time() { return this.playing ? this.t + (performance.now() - this.tAt) / 1000 * this.r : this.t; }
  state() {
    if (!this.ready) return MEDIA_STATE.UNSTARTED;
    if (this.ended) return MEDIA_STATE.ENDED;
    return this.playing ? MEDIA_STATE.PLAYING : MEDIA_STATE.PAUSED;
  }
  // Only some Vimeo videos allow speed changes; once one refuses, small drifts are left alone.
  setRate(r) {
    if (!this.ready || this.noRate || r === this.r) return;
    this.p.setPlaybackRate(r).then(() => { this.r = r; }).catch(() => { this.noRate = true; });
  }
  rate() { return this.r; }
  setVolume(v) { if (this.ready) this.p.setVolume(Math.max(0, Math.min(1, Number(v) / 100))).catch(() => {}); }
  setMuted(m) { if (this.ready) this.p.setMuted(!!m).catch(() => {}); }
  setCaptions(on) { super.setCaptions(on); this.applyCaptions(); }
  /** Vimeo's own captions: an English track when there is one, else the first; or none. */
  applyCaptions() {
    if (!this.ready || this.destroyed) return;
    const p = this.p;
    if (!this.captions) { p.disableTextTrack().catch(() => {}); return; }
    p.getTextTracks().then(tracks => {
      if (this.destroyed || !this.captions || !tracks || !tracks.length) return;
      const t = tracks.find(x => /^en/i.test(x.language || '')) || tracks[0];
      return p.enableTextTrack(t.language, t.kind);
    }).catch(() => {});
  }
  destroy() {
    this.destroyed = true;
    if (this.p) this.p.destroy().catch(() => {});
    this.div.remove();
  }
}

/**
 * Fallback display source shown when an untrusted media link is rejected.
 * @class NoticeSource
 * @extends {BaseMediaSource}
 */
class NoticeSource extends BaseMediaSource {
  /**
   * @param {Object} opts - Source configuration options.
   * @param {string} text - Message text to display.
   */
  constructor(opts, text) {
    super(opts);
    this.live = true;
    this.ready = true;
    const d = this.el = document.createElement('div');
    d.textContent = text;
    Object.assign(d.style, { display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
      width: '100%', height: '100%', padding: '0 10%', boxSizing: 'border-box', color: '#ddd', background: '#000',
      font: '4vw sans-serif' });
    opts.container.appendChild(d);
  }
  play() {}
  pause() {}
  seek() {}
  time() { return 0; }
  state() { return MEDIA_STATE.PAUSED; }
  setVolume() {}
  setMuted() {}
  destroy() { this.el.remove(); }
}

/**
 * A picture (a .jpg, .png, .gif...), shown on the screen until the host moves on. It has no
 * length, sound or time, so it shows as a live stream does: nothing to sync, pause or turn down.
 * @class ImageSource
 * @extends {BaseMediaSource}
 */
class ImageSource extends BaseMediaSource {
  /** @param {Object} opts - Source configuration options. */
  constructor(opts) {
    super(opts);
    this.live = true;
    const img = this.el = document.createElement('img');
    // Not saying which page it's shown on: many sites refuse their pictures to other sites' pages.
    img.referrerPolicy = 'no-referrer';
    img.alt = '';
    Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'contain', background: '#000', display: 'block' });
    img.addEventListener('load', () => { this.ready = true; });
    img.addEventListener('error', () => { if (!this.destroyed) opts.onError("Couldn't show this image. The link may be wrong, or the site may not allow it here."); });
    img.src = opts.link;
    opts.container.appendChild(img);
  }
  play() {}
  pause() {}
  seek() {}
  time() { return 0; }
  state() { return this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING; }
  setVolume() {}
  setMuted() {}
  destroy() { this.destroyed = true; this.el.remove(); }
}

/**
 * Controller class that transparently switches between YouTube and alternative media player sources.
 * Implements the standard YouTube player interface (`playVideo`, `pauseVideo`, `seekTo`, etc.)
 * so the player controller operates seamlessly with any media provider.
 * @class MediaSwitch
 */
class MediaSwitch {
  /**
   * @param {Object} yt - The YouTube player instance.
   * @param {Object} opts - Player configuration and callbacks.
   * @param {function(string): string} opts.getId - Extracts YouTube video ID.
   * @param {function(string, number): void} opts.onDuration - Duration reporting callback.
   * @param {function(string): void} opts.onError - Error handling callback.
   * @param {function(): boolean} [opts.allowUntrusted] - Permission check for untrusted sources.
   * @param {function(): boolean} [opts.allowMature] - Whether titles for adults (Tubi, the Internet Archive) may play.
   * @param {function(string): Promise<{url: string, mature: boolean}|null>} [opts.deviceStream] - A Tubi stream looked up
   *   from this viewer's own device, and whether its title is for adults, or null (the server's lookup is used then).
   * @param {function(): void} [opts.requestClick] - Requests synthetic gesture/click for sound.
   */
  constructor(yt, opts) {
    this.yt = yt;
    this.opts = opts;
    this.source = null; // the player for a non-YouTube link, while one is playing
    this.volume = 100;
    this.muted = false;
    this.captions = true;
    this.container = document.getElementById('media-other');
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'media-other';
      Object.assign(this.container.style, { position: 'absolute', inset: '0', background: '#000', display: 'none', zIndex: '5' });
      // On the stage with the YouTube player (see fit-screen.js), or the page without one.
      (document.getElementById('stage') || document.body).appendChild(this.container);
    }
  }

  /**
   * Loads and initiates playback for a media URL with the appropriate player adapter.
   * @param {string} link - Canonical playback URL.
   * @param {number} start - Start playback offset in seconds.
   * @param {Object} [item] - The playlist item (its title and picture, shown for a radio station).
   */
  loadMedia(link, start, item) {
    const media = window.MediaSources ? MediaSources.detect(link) : null;
    if (!media || media.type === 'youtube') {
      this.loadVideoById(this.opts.getId(link), start);
      return;
    }
    this.stopSource();
    try { this.yt.stopVideo(); } catch (e) {}
    this.showYouTube(false);
    // Files and streams from any site only play where this viewer's world allows them.
    if (!MediaSources.isTrusted(media) && !(this.opts.allowUntrusted && this.opts.allowUntrusted())) {
      this.source = new NoticeSource({ container: this.container }, MediaSources.UNTRUSTED_MESSAGE);
      this.opts.onError(MediaSources.UNTRUSTED_MESSAGE, false, link);
      return;
    }
    const opts = {
      container: this.container, link, start: Number(start) || 0, volume: this.volume, muted: this.muted,
      captions: this.captions,
      title: String((item && item.title) || ''), thumbnail: String((item && item.thumbnail) || ''),
      onDuration: seconds => this.opts.onDuration(link, seconds),
      // Only while it's still the source: one replaced or stopped since says nothing (see stopSource).
      onError: (message, notice) => { if (!opts.stale) this.opts.onError(message, notice, link); },
      requestClick: () => { if (this.opts.requestClick) this.opts.requestClick(); },
      deviceStream: this.opts.deviceStream,
      allowMature: this.opts.allowMature
    };
    if (media.type === 'twitch') this.source = new TwitchSource(opts, media);
    else if (media.type === 'twitchclip') this.source = new TwitchClipSource(opts, media);
    else if (media.type === 'vimeo') this.source = new VimeoSource(opts, media);
    else if (media.type === 'vdoninja') this.source = new VdoNinjaSource(opts, media);
    else if (media.type === 'sdq') this.source = new SdqSource(opts, media);
    else if (media.type === 'image') this.source = new ImageSource(opts);
    else if (media.type === 'bilibili') {
      // Bilibili's videos have no rating, so they only play where the world allows titles for adults.
      if (this.opts.allowMature && this.opts.allowMature()) this.source = new BilibiliSource(opts, media);
      else {
        this.source = new NoticeSource({ container: this.container }, MediaSources.matureMessage(media));
        this.opts.onError(MediaSources.matureMessage(media), false, link);
      }
    }
    else this.source = new VideoElementSource(opts, media);
    this.showNowPlaying();
  }

  /**
   * The song a radio station says it's playing (the server's NOW_PLAYING), shown on the station's
   * card while that station plays. Kept with its link, as it may come before the card is made.
   * @param {string} link - The station's playlist link.
   * @param {string} text - The song, or '' for none.
   */
  setNowPlaying(link, text) {
    this.nowPlaying = { link: String(link || ''), text: String(text || '') };
    this.showNowPlaying();
  }

  showNowPlaying() {
    const card = this.source && this.source.radioCard;
    if (!card) return;
    const np = this.nowPlaying;
    card.setSong(np && this.source.opts && np.link === this.source.opts.link ? np.text : '');
  }

  /** Destroys the active non-YouTube player source instance. */
  stopSource() {
    // Its opts are marked stale, so anything it says from now on (a late error) is dropped.
    if (this.source) { if (this.source.opts) this.source.opts.stale = true; this.source.destroy(); this.source = null; }
  }

  /** Toggles visibility between YouTube iframe and alternative media container. */
  showYouTube(show) {
    this.container.style.display = show ? 'none' : 'block';
    const iframe = this.yt.getIframe && this.yt.getIframe();
    if (iframe) iframe.style.visibility = show ? 'visible' : 'hidden';
  }

  /** Checks if the active media stream is live. @returns {boolean} */
  isLive() { return !!(this.source && this.source.isLive()); }
  /** Checks if currently playing a YouTube source. @returns {boolean} */
  isYouTube() { return !this.source; }

  // --- The YouTube player's methods that player.js uses ---
  loadVideoById(id, start) {
    if (this.source) { this.stopSource(); this.showYouTube(true); }
    this.yt.loadVideoById(id, start);
  }
  playVideo() { this.source ? this.source.play() : this.yt.playVideo(); }
  pauseVideo() { this.source ? this.source.pause() : this.yt.pauseVideo(); }
  seekTo(t) { this.source ? this.source.seek(t) : this.yt.seekTo(t); }
  getCurrentTime() { return this.source ? this.source.time() : this.yt.getCurrentTime(); }
  getPlayerState() { return this.source ? this.source.state() : this.yt.getPlayerState(); }
  setPlaybackRate(r) { this.source ? this.source.setRate(r) : this.yt.setPlaybackRate(r); }
  getPlaybackRate() { return this.source ? this.source.rate() : this.yt.getPlaybackRate(); }
  getVolume() { return this.source ? this.volume : this.yt.getVolume(); }
  setVolume(v) {
    this.volume = Number(v);
    this.yt.setVolume(v);
    if (this.source) this.source.setVolume(v);
  }
  mute() { this.muted = true; this.yt.mute(); if (this.source) this.source.setMuted(true); }
  unMute() { this.muted = false; this.yt.unMute(); if (this.source) this.source.setMuted(false); }
  /** Captions on or off for the other players (YouTube's are set through its captions module). */
  setCaptions(on) { this.captions = !!on; if (this.source) this.source.setCaptions(this.captions); }
  // YouTube's captions module, so these do nothing while another source is playing.
  getVideoData() { return this.source ? { video_id: '' } : this.yt.getVideoData(); }
  loadModule(n) { if (!this.source) this.yt.loadModule(n); }
  unloadModule(n) { if (!this.source) this.yt.unloadModule(n); }
  setOption(a, b, c) { if (!this.source) this.yt.setOption(a, b, c); }
  getOption(a, b) { return this.source ? undefined : this.yt.getOption(a, b); }
}
window.MediaSwitch = MediaSwitch;

// Fullscreen breaks the in-world screen until the space is rejoined, so leave it at once if any
// embedded player (or its controls) asks for it.
['fullscreenchange', 'webkitfullscreenchange'].forEach(name => document.addEventListener(name, () => {
  const el = document.fullscreenElement || document.webkitFullscreenElement;
  if (!el) return;
  console.log('Fire-V-Player: leaving fullscreen');
  try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {}
}));
