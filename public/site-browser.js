// Generated from src/site-browser/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['site-browser'] = '__FVP_BUILD__';

var FireSiteBrowser = (() => {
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

  // src/site-browser/index.ts
  var index_exports = {};
  __export(index_exports, {
    FireSiteBrowser: () => FireSiteBrowser
  });

  // src/site-browser/constants.ts
  var SITES = {
    shoutcast: { url: "https://directory.shoutcast.com/", name: "Shoutcast" },
    tubi: { url: "https://tubitv.com/", name: "Tubi" },
    internetradio: { url: "https://www.internet-radio.com/", name: "internet-radio.com" },
    soundcloud: { url: "https://soundcloud.com/discover", name: "SoundCloud", search: "https://soundcloud.com/search/sounds?q=" },
    audiomack: { url: "https://audiomack.com/", name: "Audiomack", search: "https://audiomack.com/search?q=" },
    youtube: { url: "https://www.youtube.com/", name: "YouTube" },
    twitch: { url: "https://www.twitch.tv/directory/all", name: "Twitch", search: "https://www.twitch.tv/search?term=" },
    vimeo: { url: "https://vimeo.com/watch", name: "Vimeo", search: "https://vimeo.com/search?q=" },
    archive: { url: "https://archive.org/details/movies", name: "Internet Archive" },
    archiveaudio: { url: "https://archive.org/details/audio", name: "Internet Archive" },
    loc: { url: "https://www.loc.gov/film-and-videos/", name: "Library of Congress", search: "https://www.loc.gov/film-and-videos/?q=" },
    nasa: { url: "https://plus.nasa.gov/", name: "NASA+" },
    eso: { url: "https://www.eso.org/public/videos/", name: "ESO" },
    esodome: { url: "https://www.eso.org/public/videos/archive/category/fulldome/", name: "ESO" },
    bilibili: { url: "https://www.bilibili.com/", name: "Bilibili", search: "https://search.bilibili.com/all?keyword=" },
    // Every site's videos are searched here, and open on their own sites.
    peertube: { url: "https://sepiasearch.org/", name: "PeerTube", search: "https://sepiasearch.org/search?search=" },
    // Lists what's live now, each on its own site (see PAGE_SCRIPT for how those are told).
    owncast: { url: "https://owncast.directory/", name: "Owncast" },
    audius: { url: "https://audius.co/trending", name: "Audius" },
    beatsaver: { url: "https://beatsaver.com/", name: "BeatSaver" },
    mixcloud: { url: "https://www.mixcloud.com/discover/", name: "Mixcloud" },
    // Hayasaka's songs are JioSaavn's, and only JioSaavn has a page for each.
    hayasaka: { url: "https://www.jiosaavn.com/", name: "JioSaavn" },
    monochrome: { url: "https://monochrome.st/", name: "Monochrome" },
    amhook: { url: "https://music.zhaarey.cn/", name: "am-hook" },
    fantastic: { url: "https://music.1412520.xyz/", name: "Fantastic" },
    radiobrowser: { url: "https://www.radio-browser.info/", name: "Radio Browser" },
    somafm: { url: "https://somafm.com/", name: "SomaFM" },
    rcast: { url: "https://www.rcast.net/dir", name: "Rcast", search: "https://www.rcast.net/dir?q=" },
    ondacast: { url: "https://ondacast.com/", name: "OndaCast", search: "https://ondacast.com/search?q=" }
  };
  var PAGE_W = 1280;
  var PAGE_H = 800;
  var WIDTH_M = 1.6;
  var PIXELS_PER_M = 1300;
  var INJECT_EVERY_MS = 1e3;
  var CHECK_EVERY_MS = 2e3;
  var RESEND_EVERY = 5;

  // src/site-browser/page-script.ts
  var PAGE_SCRIPT = `(function () {
  if (window.__fvpBrowse) return;
  window.__fvpBrowse = true;
  function send(msg) {
    msg.from = 'fvp-browse';
    var json = JSON.stringify(msg), tries = 0;
    (function attempt() {
      if (window.O && typeof window.O.sendMessage === 'function') { try { window.O.sendMessage('app', json); } catch (e) {} return; }
      if (++tries < 200) setTimeout(attempt, 50);
    })();
  }
  // The panel stops sending this whole script once the page says it has it.
  send({ type: 'hello' });
  // A site's alert(), confirm() or prompt() would wait for a dialog a headset never shows (Quest:
  // an Android dialog outside the world), and every page in the world waits with it (they share
  // one thread): Shoutcast alerts each time a station can't play here. It shows as a note instead.
  // On Shoutcast its alert is its own player failing: the page can't play a station that streams
  // over http (the browser blocks it on an https page), though the Fire Player can play it, so the
  // note says that instead (the panel sends its words, translated, with the offer).
  var siteNote = 'The website can\\'t play this station itself.';
  var note = null, noteTimer = 0;
  function showNote(text) {
    text = String(text == null ? '' : text).replace(/\\s+/g, ' ').trim().slice(0, 300);
    if (!text) return;
    send({ type: 'alert', text: text });
    if (/shoutcast\\.com$/.test(location.hostname)) text = siteNote;
    if (!note) {
      note = document.createElement('div');
      note.style.cssText = 'position:fixed;left:18px;right:18px;bottom:18px;z-index:2147483647;padding:14px 18px;border-radius:12px;background:rgba(183,28,28,0.95);color:#fff;font:20px sans-serif;box-shadow:0 2px 12px rgba(0,0,0,0.5)';
      note.addEventListener('click', function () { if (note) note.style.display = 'none'; });
    }
    note.textContent = text;
    note.style.display = 'block';
    if (!note.parentNode) (document.body || document.documentElement).appendChild(note);
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { if (note) note.style.display = 'none'; }, 10000);
  }
  try {
    window.alert = function (m) { showNote(m); };
    window.confirm = function (m) { showNote(m); return false; };
    window.prompt = function (m) { showNote(m); return null; };
  } catch (e) {}
  // The page's sound plays at the Fire Player's volume (window.__fvpSetVolume, from the panel):
  // each audio or video element's own volume is scaled by it, whatever the site sets.
  var level = 1;
  var desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  // The volume the site wants: what it set through the hook, or (set before the hook was in) the
  // element's own, kept before it is first scaled.
  function want(el) {
    if (el.__fvpWant == null) { var v = 1; try { v = Number(desc.get.call(el)); } catch (e) {} el.__fvpWant = isFinite(v) ? v : 1; }
    return el.__fvpWant;
  }
  function apply(el) { try { desc.set.call(el, Math.max(0, Math.min(1, want(el) * level))); } catch (e) {} }
  var made = [];
  if (desc && desc.set) {
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
      configurable: true, enumerable: desc.enumerable,
      get: function () { return want(this); },
      set: function (v) { this.__fvpWant = Number(v); apply(this); }
    });
    var play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (made.indexOf(this) < 0) { made.push(this); if (made.length > 50) made.shift(); }
      this.__fvpAt = Date.now();
      apply(this);
      return play.apply(this, arguments);
    };
  }
  window.__fvpSetVolume = function (v) {
    v = Math.max(0, Math.min(1, Number(v)));
    if (!isFinite(v)) return;
    level = v;
    made.forEach(apply);
    var els = document.querySelectorAll('audio,video');
    for (var i = 0; i < els.length; i++) apply(els[i]);
  };
  // An audio or video element gets the level as it's put on the page, before it can play (one
  // that autoplays starts without play()), and again whenever it starts.
  function applyIn(node) {
    if (!node || node.nodeType !== 1) return;
    if (node instanceof HTMLMediaElement) apply(node);
    if (node.querySelectorAll) { var els = node.querySelectorAll('audio,video'); for (var i = 0; i < els.length; i++) apply(els[i]); }
  }
  try {
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) applyIn(list[i].addedNodes[j]);
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  document.addEventListener('play', function (e) { if (e.target instanceof HTMLMediaElement) { e.target.__fvpAt = Date.now(); apply(e.target); } }, true);
  // A site that changes page without loading one (Tubi, YouTube) sets the new title a moment
  // later, or a few seconds later on a slow connection, so a title that changes soon after is
  // sent too.
  var last = '', timer = 0, moved = 0, told = null;
  function tellPage() {
    var href = location.href, msg = { type: 'page', url: href, title: document.title };
    // An Owncast stream's own site, which only its page tells from any other: its address is marked.
    if (location.pathname === '/' && /Owncast v\\d/.test(String(window.configHydration || ''))) msg.url = location.origin + '/#owncast';
    told = msg.title;
    // An Internet Archive collection has an address like a film's, so the Archive is asked.
    var item = /^(www\\.)?archive\\.org$/.test(location.hostname) && /^\\/details\\/([A-Za-z0-9._-]{1,200})/.exec(location.pathname);
    if (!item || typeof fetch !== 'function') { send(msg); return; }
    fetch('/metadata/' + item[1] + '/metadata/mediatype').then(function (r) { return r.json(); }).then(function (j) {
      msg.media = String(j && j.result || '');
    }).catch(function () {}).then(function () { if (location.href === href) send(msg); });
  }
  function checkPage() {
    if (location.href === last) {
      if (told !== null && document.title !== told && Date.now() - moved < 10000) tellPage();
      return;
    }
    last = location.href;
    moved = Date.now();
    told = null;
    clearTimeout(timer);
    timer = setTimeout(tellPage, 1200);
  }
  // What plays on the page when its address doesn't say: a song played from a list, one the site
  // went on to by itself, or a video still playing in a corner after its page was left. The links
  // that may be its own go to the panel (which knows a song's link from any other), the surest
  // first: the site's own player bar, a link named as what plays is, then what was clicked to play it.
  var nowTold = null, quiet = 0, clicked = null, stationId = '', played = null;
  // The links in an element, each once, with its name. A page's many links say nothing.
  function linksIn(el, most) {
    var as = el.querySelectorAll('a[href]'), list = [], seen = {};
    for (var i = -1; i < as.length; i++) {
      var a = i < 0 ? el : as[i];
      if (i < 0 && !(a.matches && a.matches('a[href]'))) continue;
      // A button made as a link goes nowhere.
      if (!/^https?:/.test(a.href) || /^(#|$)/.test(a.getAttribute('href'))) continue;
      var url = a.href, name = String(a.getAttribute('title') || a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200);
      if (!seen[url]) {
        if (list.length >= most) return [];
        list.push(seen[url] = { url: url, title: '' });
      }
      if (name) seen[url].title = name;
    }
    return list;
  }
  // Each link once, where it first is, with the first name it has.
  function once(list) {
    var seen = {};
    return list.filter(function (l) {
      var had = seen[l.url];
      if (!had) { seen[l.url] = l; return true; }
      if (!had.title) had.title = l.title;
      if (!l.weak) had.weak = undefined;
      return false;
    });
  }
  // The nearest links round an element: its card's.
  function linksRound(el) {
    for (var i = 0; el && el !== document.body && i < 9; i++, el = el.parentElement) {
      if (!el.querySelectorAll) continue;
      var list = linksIn(el, 12);
      if (list.length) return once(list.concat(el.parentElement && el.parentElement !== document.body ? linksIn(el.parentElement, 12) : []));
    }
    return [];
  }
  document.addEventListener('click', function (e) {
    var el = e.target;
    if (!el || (bar && bar.contains(el))) return;
    clicked = { at: Date.now(), href: location.href, links: linksRound(el) };
    // These ask a visitor to sign in instead of playing a song from a list. The
    // Fire Player needs no account for it, so the song whose play button was pressed is offered.
    var press = /(soundcloud|jiosaavn|mixcloud)\\.com$/.test(location.hostname) && el.closest && el.closest('a,button,[role="button"],.o-snippet__action');
    if (press && clicked.links.length && /(^|[^a-z])play([^a-z]|$)|playButton|o-snippet__action/i.test([press.getAttribute('aria-label'), press.title, press.className].join(' '))) {
      send({ type: 'playing', links: weak(clicked.links), pressed: true });
      nowTold = 'pressed';
    }
  }, true);
  // The site's player bar: what is fixed along the bottom of the page.
  function playerBars() {
    var found = [];
    [0.08, 0.3, 0.6].forEach(function (x) {
      var el = document.elementFromPoint && document.elementFromPoint(innerWidth * x, innerHeight - 24), fixed = null;
      for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        if (/fixed|sticky/.test(getComputedStyle(el).position) && el.getBoundingClientRect().height < 260) fixed = el;
      }
      if (fixed && fixed !== note && found.indexOf(fixed) < 0) found.push(fixed);
    });
    return found;
  }
  // What plays aloud on the page, the last one started. A muted one is a preview or an advert.
  function playingMedia() {
    var on = document.querySelectorAll('audio,video'), all = made.slice(), best = null;
    for (var i = 0; i < on.length; i++) if (all.indexOf(on[i]) < 0) all.push(on[i]);
    all.forEach(function (m) {
      if (m.paused || m.ended || m.muted || !(m.currentTime > 0)) return;
      if (!best || (m.__fvpAt || 0) >= (best.__fvpAt || 0)) best = m;
    });
    return best;
  }
  // { links }: a weak one, only near what plays, counts just on a page that is nothing's own.
  function weak(list) { return list.map(function (l) { return { url: l.url, title: l.title, weak: true }; }); }
  function playingLinks(media) {
    var host = location.hostname, src = String(media.currentSrc || ''), m;
    if (/youtube\\.com$/.test(host)) {
      var yt = media.closest && media.closest('.html5-video-player'), d = null;
      if (!yt || yt.classList.contains('ad-showing')) return null;
      try { d = yt.getVideoData(); } catch (e) {}
      if (!d || !d.video_id) return null;
      return { links: [{ url: location.href.indexOf(d.video_id) >= 0 ? location.href : 'https://www.youtube.com/watch?v=' + d.video_id, title: d.title || '' }] };
    }
    var meta = null, bars = playerBars(), links = [], texts = [];
    try { meta = navigator.mediaSession && navigator.mediaSession.metadata; } catch (e) {}
    if (/radio-browser\\.info$/.test(host)) {
      var name = bars.length ? String(bars[0].innerText || '').trim().split('\\n')[0] : '';
      return stationId ? { links: [{ url: 'https://www.radio-browser.info/history/' + stationId, title: name }] } : null;
    }
    m = /^https:\\/\\/[a-z0-9]+\\.somafm\\.com\\/([a-z0-9]+)-\\d+-[a-z0-9]+/.exec(src);
    if (m) return { links: [{ url: 'https://somafm.com/' + m[1] + '/', title: location.pathname.indexOf('/player') === 0 ? document.title : '' }] };
    if (/soundcloud\\.com$/.test(host)) {
      var badge = document.querySelector('a.playbackSoundBadge__titleLink');
      return badge ? { links: linksIn(badge, 1) } : null;
    }
    bars.forEach(function (b) { links = links.concat(linksIn(b, 40)); });
    // A bar that names the song without a link to it (Audius): the link on the page of that name,
    // the one nearest the bar's other words (who it's by) first.
    if (meta && meta.title) texts.push(String(meta.title).trim());
    bars.forEach(function (b) {
      var w = document.createTreeWalker(b, 4), n;
      while ((n = w.nextNode()) && texts.length < 12) {
        var t = n.nodeValue.replace(/\\s+/g, ' ').trim();
        if (t.length > 1 && !/^[\\d:\\/ .-]+$/.test(t)) texts.push(t);
      }
    });
    if (texts.length) {
      var as = document.querySelectorAll('a[href]'), named = [];
      for (var i = 0; i < as.length && i < 1500; i++) {
        var at = texts.indexOf(as[i].textContent.replace(/\\s+/g, ' ').trim());
        if (at < 0 || !/^https?:/.test(as[i].href)) continue;
        var card = as[i], score = 0;
        // Nearer words count for more: a card's own, rather than the next card's.
        for (var up = 6; up > 0 && card.parentElement && card.parentElement !== document.body; up--) {
          card = card.parentElement;
          texts.forEach(function (t, k) { if (k !== at && t !== texts[at] && card.textContent.indexOf(t) >= 0) score += up; });
        }
        named.push({ url: as[i].href, title: texts[at], at: at, score: score });
      }
      named.sort(function (a, b) { return a.at - b.at || b.score - a.score; });
      links = links.concat(named.map(function (n) { return { url: n.url, title: n.title }; }));
    }
    if (clicked && clicked.href === location.href && media.__fvpAt && media.__fvpAt - clicked.at < 8000 && media.__fvpAt >= clicked.at - 1000) {
      links = links.concat(weak(clicked.links));
      media.__fvpFrom = clicked.links;
    } else if (media.__fvpFrom && media.__fvpFromSrc === src) links = links.concat(weak(media.__fvpFrom));
    if (links.length) { media.__fvpFromSrc = src; return { links: links }; }
    // A channel that plays on in a corner of Twitch after its page was left, and a video on a page
    // of others (Twitch's front page): the links round it.
    if (/twitch\\.tv$/.test(host) && media.__fvpPage && media.__fvpPageSrc === src) links.push({ url: media.__fvpPage, title: media.__fvpTitle || '' });
    else { media.__fvpPage = location.href; media.__fvpPageSrc = src; media.__fvpTitle = document.title; }
    return { links: weak(links.concat(linksRound(media))) };
  }
  // "Leave this page?" would wait for a dialog nobody can see too, as alert() would (see above).
  window.addEventListener('beforeunload', function (e) { e.stopImmediatePropagation(); }, true);
  function checkPlaying() {
    var media = playingMedia();
    if (!media) {
      // Stopped a while, not between two songs: no longer what plays. One paused is still the one
      // picked for half a minute, to add it without its sound.
      if (nowTold !== '' && (nowTold === null || ++quiet > (played && played.paused && !played.ended && played.currentTime > 0 ? 20 : 3))) { nowTold = ''; send({ type: 'playing', links: [] }); }
      return;
    }
    quiet = 0;
    played = media;
    var now = null;
    try { now = playingLinks(media); } catch (e) {}
    if (!now || !now.links.length) return;
    now.links = once(now.links).slice(0, 40);
    var key = JSON.stringify(now.links.map(function (l) { return l.url; }));
    if (key === nowTold) return;
    nowTold = key;
    send({ type: 'playing', links: now.links });
  }
  // Radio Browser counts a station played by asking for its address, by its id.
  if (/radio-browser\\.info$/.test(location.hostname)) {
    try {
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          var m = /\\/(?:json|xml)\\/url\\/([0-9a-f-]{36})/.exec(e.name);
          if (m) stationId = m[1];
        });
      }).observe({ type: 'resource', buffered: true });
    } catch (e) {}
  }
  setInterval(checkPage, 700);
  checkPage();
  // At once too: what played on the page before this one doesn't play any more.
  checkPlaying();
  setInterval(checkPlaying, 1500);
  // Shoutcast plays a station with its own startPlayStation(station).
  var wrapped = false;
  function wrap() {
    if (wrapped || typeof window.startPlayStation !== 'function') return;
    wrapped = true;
    var play = window.startPlayStation;
    window.startPlayStation = function (st) {
      try { if (st && st.ID) send({ type: 'station', id: String(st.ID), name: String(st.Name || ''), genre: String(st.Genre || '') }); } catch (e) {}
      return play.apply(this, arguments);
    };
  }
  if (/shoutcast\\.com$/.test(location.hostname)) {
    wrap();
    var n = 0; var t = setInterval(function () { wrap(); if (wrapped || ++n > 60) clearInterval(t); }, 500);
    // A station's .m3u, .pls or .xspf download link would only download here: it offers the station.
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href*="tunein-station"]');
      var m = a && /[?&]id=(\\d{1,12})/.exec(a.getAttribute('href') || '');
      if (!m) return;
      e.preventDefault(); e.stopPropagation();
      var row = a.closest('tr');
      var name = row && row.querySelector('td.radio-name');
      send({ type: 'station', id: m[1], name: name ? String(name.textContent || '').trim() : '', genre: '' });
    }, true);
  }
  // New tabs and windows open here instead, as Browse has one window and a press would do nothing:
  // Bilibili opens every video in a new tab and its front page's search in a new window, and
  // Owncast's directory each stream. Not a file for a radio app, which would only download.
  var LIST_FILE = /\\.(m3u8?|pls|xspf|asx|ram|qtl)$/i;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[target]');
    if (!a || e.button || /^_(self|top|parent)$/i.test(a.target) || a.hasAttribute('download')) return;
    if (/^https?:$/.test(a.protocol) && !LIST_FILE.test(a.pathname)) a.target = '_self';
  }, true);
  var openWindow = window.open;
  // Only the site's own pages, and only for a press: the rest are adverts. The radio sites' are
  // small players for stations, which are offered from their Play buttons (below).
  window.open = function (url) {
    var to = null, active = navigator.userActivation, site = function (host) { return host.split('.').slice(-2).join('.'); };
    try { to = url ? new URL(String(url), location.href) : null; } catch (e) {}
    if (!to || !/^https?:$/.test(to.protocol) || site(to.hostname) !== site(location.hostname) || LIST_FILE.test(to.pathname) ||
      (active && !active.isActive) || /(shoutcast|internet-radio)\\.com$/.test(location.hostname)) return openWindow.apply(window, arguments);
    location.href = to.href;
    return window;
  };
  // internet-radio.com plays a station from its Play button, which holds the stream. Its own player
  // plays it here too, but one it opens in a popup (an http stream) would open nothing here.
  if (/internet-radio\\.com$/.test(location.hostname)) {
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('[data-stream-url]');
      if (!b) return;
      if (b.getAttribute('data-popup') === 'true') { e.preventDefault(); e.stopPropagation(); }
      // A row of stations, or a station's own page (its Play button at the top).
      var row = b.closest('tr, .similar-row');
      var a = row ? row.querySelector('a[href^="/station/"]') : null;
      var m = /^\\/station\\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\\/?$/.exec(a ? a.getAttribute('href') || '' : row ? '' : location.pathname);
      var name = String(b.getAttribute('data-title') || '').trim();
      if (m) send({ type: 'station', site: 'internetradio', id: m[1].toLowerCase(), name: name });
      else send({ type: 'station', site: 'internetradio', stream: String(b.getAttribute('data-stream-url') || ''), name: name });
    }, true);
  }
  // The offer bar, at the top of the page.
  var bar = null;
  function button(text, color, onClick) {
    var b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'margin-left:12px;padding:10px 22px;font:bold 22px sans-serif;border:0;border-radius:22px;color:#fff;cursor:pointer;background:' + color;
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onClick(); }, true);
    return b;
  }
  function offer(o) {
    if (bar) { bar.remove(); bar = null; }
    if (!o || !o.text) return;
    bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483647;display:flex;align-items:center;padding:12px 18px;background:rgba(21,101,192,0.96);color:#fff;font:22px sans-serif;box-shadow:0 2px 12px rgba(0,0,0,0.5)';
    // Back to the search results or list it was opened from, as Browse has no buttons of its own.
    if (window.history && window.history.length > 1) {
      var back = button('←', '#455a64', function () { history.back(); });
      back.style.marginLeft = '0';
      back.style.marginRight = '14px';
      bar.appendChild(back);
    }
    var label = document.createElement('div');
    label.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    label.textContent = o.text;
    bar.appendChild(label);
    // Each button names the offer it was shown for, so the panel ignores one pressed as it changed.
    var said = function (type) { return { type: type, what: o.what || 'page', link: String(o.link || ''), token: String(o.token || '') }; };
    if (o.now) bar.appendChild(button(o.now, '#2e7d32', function () { send(said('now')); }));
    if (o.add) bar.appendChild(button(o.add, o.now ? '#1565c0' : '#2e7d32', function () { send(said('add')); }));
    if (o.extra) bar.appendChild(button(o.extra, '#6a1b9a', function () { send(said('extra')); }));
    bar.appendChild(button('\\u2715', '#455a64', function () { offer(null); }));
    (document.body || document.documentElement).appendChild(bar);
  }
  window.addEventListener('bsmessage', function (e) {
    // The action's text comes as e.detail.message.
    var msg = e && e.detail;
    if (msg && typeof msg === 'object' && 'message' in msg) msg = msg.message;
    if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (err) { return; } }
    if (msg && msg.type === 'offer') {
      // The note changes once the panel knows whether the Fire Player can play it.
      if (msg.note) {
        siteNote = String(msg.note);
        if (note && note.style.display !== 'none') note.textContent = siteNote;
      }
      offer(msg);
    }
  });
})();`;
  function volumeCheckScript(volume) {
    return `window.__fvpBrowse?(window.__fvpSetVolume&&window.__fvpSetVolume(${volume})):(window.O&&O.sendMessage&&O.sendMessage('app','{"from":"fvp-browse","type":"gone"}'))`;
  }

  // src/site-browser/browser.ts
  var FireSiteBrowser = class {
    constructor(core, opts) {
      this.core = core;
      this.opts = opts;
      this.site = "";
      this.ready = this.create().catch((e) => {
        console.warn("[SiteBrowser] Could not make the browser window:", e);
        this.failed = true;
        throw e;
      });
    }
    static sites() {
      return SITES;
    }
    /** The window's size in the world, in metres. */
    static width() {
      return WIDTH_M;
    }
    static height() {
      return WIDTH_M * PAGE_H / PAGE_W;
    }
    /** Moves the window to `position` in its parent (BS.Vector3, its middle), now or once it's made. */
    async moveTo(position) {
      this.opts.position = position;
      try {
        await this.ready;
      } catch (e) {
        return;
      }
      const go = this.go;
      if (!go || this.destroyed) return;
      try {
        if (typeof go.SetLocalPosition === "function") await go.SetLocalPosition(position);
        else if (go.transform) go.transform.localPosition = position;
      } catch (e) {
        console.warn("[SiteBrowser] Could not move the window:", e);
      }
    }
    async create() {
      const core = this.core;
      const k = WIDTH_M * PIXELS_PER_M / PAGE_W;
      const go = this.go = await core.makeObject("FireVPlayer_BrowseWindow", {
        parent: this.opts.parent,
        position: this.opts.position,
        rotation: new BS.Vector3(0, 0, 0),
        scale: new BS.Vector3(k, k, 1),
        layer: 5
      });
      if (this.destroyed) {
        core.destroyObject(go);
        return;
      }
      go.On("browser-message", (e) => this.onMessage(e));
      const url = "about:blank";
      const component = this.component = await core.addComponent(go, core.bsComponent(
        "Browser",
        { url, pageWidth: PAGE_W, pageHeight: PAGE_H, pixelsPerUnit: PIXELS_PER_M },
        "BanterBrowser",
        [url, false, PIXELS_PER_M, PAGE_W, PAGE_H, null]
      ));
      if (this.destroyed) {
        core.destroyObject(go);
        return;
      }
      try {
        if (typeof component.ToggleInteraction === "function") component.ToggleInteraction(true);
      } catch (e) {
      }
      this.scriptIn = false;
      let ticks = 0;
      const inject = () => {
        if (this.destroyed) return;
        let volume = 1;
        try {
          volume = Math.max(0, Math.min(100, Number(this.opts.getVolume()))) / 100;
        } catch (e) {
        }
        if (!Number.isFinite(volume)) volume = 1;
        const actions = [];
        if (!this.scriptIn || ++ticks % RESEND_EVERY === 0) actions.push({ actionType: "runscript", strParam1: PAGE_SCRIPT });
        actions.push({ actionType: "runscript", strParam1: volumeCheckScript(volume) });
        try {
          if (component.RunActions) component.RunActions(JSON.stringify({ actions }));
        } catch (e) {
        }
        this.injectTimer = setTimeout(inject, this.scriptIn ? CHECK_EVERY_MS : INJECT_EVERY_MS);
      };
      inject();
    }
    /** Opens a site (a key of SITES) in the window, or its search for `query`. */
    async open(site, query) {
      const s = SITES[site];
      if (!s) return;
      this.site = site;
      await this.ready;
      if (this.component) this.component.url = query && s.search ? s.search + encodeURIComponent(query) : s.url;
    }
    /** Shows the page's offer bar (see PAGE_SCRIPT), or hides it when `offer` is null. */
    offer(offer) {
      if (!this.component) return;
      const msg = Object.assign({ type: "offer" }, offer || {});
      const json = JSON.stringify({ actions: [{ actionType: "postmessage", strParam1: JSON.stringify(msg) }] });
      try {
        if (this.component.RunActions) this.component.RunActions(json);
      } catch (e) {
      }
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
      if (msg.from !== "fvp-browse") return;
      if (msg.type !== "hello" && msg.type !== "gone") {
        console.log(`[SiteBrowser] From the page: ${msg.type}${msg.url ? ` ${String(msg.url).slice(0, 120)}` : ""}${msg.id ? ` ${msg.id}` : ""}${msg.text ? ` ${String(msg.text).slice(0, 200)}` : ""}`);
      }
      if (msg.type === "gone") {
        this.scriptIn = false;
        return;
      }
      if (msg.type === "hello") {
        this.scriptIn = true;
        return;
      }
      try {
        this.opts.onMessage(msg);
      } catch (err) {
        console.warn("[SiteBrowser] Message failed:", err);
      }
    }
    destroy() {
      this.destroyed = true;
      clearTimeout(this.injectTimer);
      const go = this.go;
      this.go = null;
      this.component = null;
      try {
        if (go) this.core.destroyObject(go);
      } catch (e) {
        console.warn("[SiteBrowser] Could not remove the window:", e);
      }
    }
  };
  return __toCommonJS(index_exports);
})().FireSiteBrowser;
window.FireSiteBrowser = FireSiteBrowser;
