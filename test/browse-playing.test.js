'use strict';
// What a site plays without changing the page's address is offered too: the script put on Browse's
// pages (src/site-browser/page-script.ts) says which links may be its own, and the panel
// (src/playlist-panel/browse-offer.ts) picks the song's from them.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');

const ROOT = path.join(__dirname, '..');
function bundle(entry, globals = {}) {
  const { outputFiles } = esbuild.buildSync({ entryPoints: [path.join(ROOT, entry)], bundle: true, write: false, format: 'cjs', platform: 'node' });
  const module = { exports: {} };
  vm.runInNewContext(outputFiles[0].text, { module, exports: module.exports, console, setTimeout, clearTimeout, URL, ...globals });
  return module.exports;
}
const { PAGE_SCRIPT } = bundle('src/site-browser/page-script.ts');

// A small page: elements in a tree, which know only what the script asks of them.
class El {
  constructor(tag, attrs = {}, kids = []) {
    Object.assign(this, { tag, attrs, kids: [], parentElement: null, nodeType: 1, style: {}, listeners: {} });
    kids.forEach(k => this.appendChild(k));
  }
  appendChild(k) { if (typeof k !== 'string') k.parentElement = this; this.kids.push(k); return k; }
  get parentNode() { return this.parentElement; }
  get title() { return this.attrs.title || ''; }
  get className() { return this.attrs.class || ''; }
  get classList() { return { contains: c => this.className.split(' ').includes(c) }; }
  get textContent() { return this.kids.map(k => (typeof k === 'string' ? k : k.textContent)).join(''); }
  get innerText() { return this.textContent; }
  get href() { return new URL(this.attrs.href, this.page.location.href).href; }
  get page() { let e = this; while (e.parentElement) e = e.parentElement; return e.owner; }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  getBoundingClientRect() { return { height: 90 }; }
  contains(o) { for (; o; o = o.parentElement) if (o === this) return true; return false; }
  addEventListener() {}
  matches(sel) {
    return sel.split(',').some(s => {
      const m = /^([a-z]*)(?:\.([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(s.trim());
      return !!m && (!m[1] || m[1] === this.tag) && (!m[2] || this.classList.contains(m[2])) && (!m[3] || (m[4] === undefined ? m[3] in this.attrs : this.attrs[m[3]] === m[4]));
    });
  }
  closest(sel) { for (let e = this; e; e = e.parentElement) if (e.matches(sel)) return e; return null; }
  querySelectorAll(sel) { return this.kids.flatMap(k => (typeof k === 'string' ? [] : [...(k.matches(sel) ? [k] : []), ...k.querySelectorAll(sel)])); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
class Media extends El {
  constructor(tag, src) { super(tag); Object.assign(this, { currentSrc: src, paused: true, ended: false, muted: false, currentTime: 0 }); }
}
Object.defineProperty(Media.prototype, 'volume', { configurable: true, get() { return 1; }, set() {} });
Media.prototype.play = function () { this.paused = false; this.currentTime = 1; };
const a = (href, ...kids) => new El('a', { href }, kids);
const div = (...kids) => new El('div', {}, kids);

function open(href, body, { bar = null, resources = [] } = {}) {
  let now = 100000;
  const ticks = [];
  const heard = {};
  const u = new URL(href);
  const location = { href, hostname: u.hostname, pathname: u.pathname };
  const root = new El('html', {}, [body]);
  const document = {
    title: 'The page', body, documentElement: root,
    addEventListener: (type, fn) => (heard[type] = heard[type] || []).push(fn),
    querySelectorAll: s => root.querySelectorAll(s), querySelector: s => root.querySelector(s),
    elementFromPoint: () => bar || body,
    createTreeWalker: el => {
      const all = [];
      const walk = e => e.kids.forEach(k => (typeof k === 'string' ? all.push({ nodeValue: k }) : walk(k)));
      walk(el);
      return { nextNode: () => all.shift() || null };
    }
  };
  root.owner = { location };
  const mod = bundle('src/playlist-panel/browse.ts', { MediaSources, window: { MediaSources }, Commands: { RADIO_CHECK: 'radio-check' } });
  const panel = { core: { sendMessage: () => true, player: { playlist: [] } }, tr: t => t, renderSoon() {}, setStatus() {}, destroyed: false };
  const told = [];
  const sandbox = {
    location, document, HTMLMediaElement: Media, JSON, Object, Math, Number, String, isFinite, innerWidth: 1280, innerHeight: 800, navigator: {},
    getComputedStyle: el => ({ position: el === bar ? 'fixed' : 'static' }), Date: { now: () => now },
    MutationObserver: class { observe() {} },
    PerformanceObserver: class { constructor(fn) { this.fn = fn; } observe() { this.fn({ getEntries: () => resources.map(name => ({ name })) }); } },
    setInterval: fn => ticks.push(fn), clearInterval() {}, clearTimeout() {}, setTimeout: () => 1,
    addEventListener: (type, fn) => (heard['window ' + type] = fn),
    O: { sendMessage: (_, json) => { const m = JSON.parse(json); told.push(m); mod.onBrowseMessage(panel, m); clearTimeout(panel.radioCheckTimer); } }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(PAGE_SCRIPT, sandbox);
  return {
    panel, told, heard, location,
    click: el => heard.click.forEach(fn => fn({ target: el, preventDefault() {}, stopPropagation() {} })),
    tick: (n = 1) => { for (let i = 0; i < n; i++) { now += 1500; ticks.forEach(fn => fn()); } },
    page: (url, title) => mod.onBrowseMessage(panel, { type: 'page', url, title }),
    offer: () => (panel.browseOffer ? [panel.browseOffer.link, panel.browseOffer.title] : null)
  };
}

test('a song played from a list is offered by the link in the player bar', () => {
  const bar = div(a('/taylor', 'Taylor'), a('/taylor/song/the-song', 'The Song'));
  const p = open('https://audiomack.com/trending', new El('body', {}, [div(a('/other/song/b', 'B')), bar]), { bar });
  p.tick();
  assert.equal(p.offer(), null, 'the bar shows a song before it plays');
  const song = new Media('audio', 'https://cdn.test/1.mp3');
  song.play();
  p.tick();
  assert.deepEqual(p.offer(), ['https://audiomack.com/taylor/song/the-song', 'The Song']);
  bar.kids[1].attrs.href = '/taylor/song/next';
  bar.kids[1].kids = ['Next'];
  p.tick();
  assert.deepEqual(p.offer(), ['https://audiomack.com/taylor/song/next', 'Next'], 'the song it goes on to');
});

test('a bar that only names the song: the link of that name, by the same artist', () => {
  const card = (slug, name, by) => div(div(div(a(`/${by}/${slug}`, name)), div(by)));
  const bar = div(div('Night'), div('zonii'), div('0:12'));
  const p = open('https://audius.co/trending', new El('body', {}, [card('night-1', 'Night', 'someone'), card('night-2', 'Night', 'zonii'), card('other', 'Other', 'zonii'), bar]), { bar });
  new Media('audio', 'https://cdn.test/1.mp3').play();
  p.tick();
  assert.deepEqual(p.offer(), ['https://audius.co/zonii/night-2', 'Night']);
});

test('a card clicked to play it is offered, a later song without one is not', () => {
  const play = new El('i');
  const card = (n, ...kids) => div(div(...kids), a(`/maps/${n}`, `Map ${n}`), a('/profile/1', 'Mapper'));
  const p = open('https://beatsaver.com/?q=x', new El('body', {}, [div(card('1a'), card('2b', play), ...Array.from({ length: 12 }, (_, i) => card(`3${i}`)))]));
  p.click(play);
  const song = new Media('audio', 'https://cdn.test/2b.mp3');
  song.play();
  p.tick();
  assert.deepEqual(p.offer(), ['https://beatsaver.com/maps/2b', 'Map 2b']);
  // Stopped, and another page: nothing is left to offer.
  song.paused = true;
  p.tick(25);
  p.page('https://beatsaver.com/mappers', 'Mappers');
  assert.equal(p.offer(), null);
});

test("a muted preview isn't offered, and what plays on outlasts its page", () => {
  const bar = div(a('/dj/a-show/', 'A Show'));
  const p = open('https://www.mixcloud.com/genres/house/', new El('body', {}, [bar]), { bar });
  const show = new Media('audio', 'https://cdn.test/a.m4a');
  show.play();
  show.muted = true;
  p.tick();
  assert.equal(p.offer(), null);
  show.muted = false;
  p.tick();
  assert.deepEqual(p.offer(), ['https://www.mixcloud.com/dj/a-show/', 'A Show']);
  p.page('https://www.mixcloud.com/dj/b-show/', 'B Show | Mixcloud');
  assert.deepEqual(p.offer(), ['https://www.mixcloud.com/dj/b-show/', 'B Show'], "a show's own page offers it");
  p.page('https://www.mixcloud.com/genres/', 'Genres | Mixcloud');
  assert.deepEqual(p.offer(), ['https://www.mixcloud.com/dj/a-show/', 'A Show'], 'and another page what still plays');
});

test('what stopped is no longer offered, though the page stays the same', () => {
  const bar = div(a('/dj/a-show/', 'A Show'));
  const playing = href => {
    const p = open(href, new El('body', {}, [bar]), { bar });
    const show = new Media('audio', 'https://cdn.test/a.m4a');
    show.play();
    p.tick();
    assert.equal(p.offer()[0], 'https://www.mixcloud.com/dj/a-show/');
    return [p, show];
  };
  let [p, show] = playing('https://www.mixcloud.com/genres/house/');
  show.paused = true;
  p.tick(10);
  assert.ok(p.offer(), 'paused just now: still there to add');
  p.tick(15);
  assert.equal(p.offer(), null, 'paused for long');

  [p, show] = playing('https://www.mixcloud.com/genres/house/');
  show.ended = true;
  p.tick(5);
  assert.equal(p.offer(), null, 'over');

  // On another show's own page, that page's show is offered again.
  const own = ['https://www.mixcloud.com/dj/b-show/', 'B Show'];
  p = open(own[0], new El('body', {}, [bar]), { bar });
  p.page(own[0], 'B Show | Mixcloud');
  show = new Media('audio', 'https://cdn.test/a.m4a');
  show.play();
  p.tick();
  assert.equal(p.offer()[1], 'A Show');
  show.ended = true;
  p.tick(5);
  assert.deepEqual(p.offer(), own);

  // An offer closed (X) isn't brought back, and a station offered since isn't taken away.
  show.ended = false;
  p.tick();
  p.panel.browseOffer = null;
  show.ended = true;
  p.tick(5);
  assert.equal(p.offer(), null);
  show.ended = false;
  p.page(own[0], 'B Show | Mixcloud');
  p.tick();
  p.panel.browseOffer = { link: 'https://radio.test/', title: 'Radio', kind: 'station' };
  show.ended = true;
  p.tick(5);
  assert.equal(p.offer()[1], 'Radio');
});

test('YouTube, Radio Browser and SomaFM say what plays in their own ways', () => {
  const video = new Media('video', 'blob:1');
  const yt = new El('div', { class: 'html5-video-player' }, [video]);
  yt.getVideoData = () => ({ video_id: 'dQw4w9WgXcQ', title: 'A Song' });
  let p = open('https://www.youtube.com/', new El('body', {}, [yt]));
  video.play();
  p.tick();
  assert.deepEqual(p.offer(), ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'A Song']);

  const id = '9c62a188-6155-486c-adb9-6b1744b32cc0';
  const bar = div('Jazz FM');
  p = open('https://www.radio-browser.info/search', new El('body', {}, [bar]), { bar, resources: [`https://de1.api.radio-browser.info/json/url/${id}`] });
  new Media('audio', 'https://radio.test/jazz').play();
  p.tick();
  assert.deepEqual(p.offer(), [`https://www.radio-browser.info/history/${id}`, 'Jazz FM']);

  p = open('https://somafm.com/player/', new El('body'));
  new Media('audio', 'https://ice6.somafm.com/groovesalad-128-mp3').play();
  p.tick();
  assert.equal(p.offer()[0], 'https://somafm.com/groovesalad/');
});

test('a play button that only asks a visitor to sign in offers its song', () => {
  const press = new El('a', { role: 'button', href: '', class: 'sc-button-play playButton' });
  const row = new El('span', { class: 'o-snippet__action' }, ['3']);
  for (const [url, button, card, link] of [
    ['https://soundcloud.com/search/sounds', press, div(press, a('/janji', 'Janji'), a('/ncs/heroes', 'Heroes')), 'https://soundcloud.com/ncs/heroes'],
    ['https://www.jiosaavn.com/search/song/x', row, div(div(row), a('/song/bones/RF80ZUZ,BEM', 'Bones')), 'https://www.jiosaavn.com/song/bones/RF80ZUZ,BEM']
  ]) {
    const p = open(url, new El('body', {}, [card]));
    p.click(button);
    assert.deepEqual(p.offer(), [link, button === press ? 'Heroes' : 'Bones'], url);
    p.tick(30);
    assert.ok(p.offer(), 'nothing ever played, so nothing stopped');
  }
});

test('the offer bar\'s own buttons are no click on the page, and no site can ask before leaving', () => {
  const p = open('https://soundcloud.com/', new El('body'));
  let stopped = false;
  p.heard['window beforeunload']({ stopImmediatePropagation() { stopped = true; } });
  assert.equal(stopped, true);
  assert.deepEqual(JSON.parse(JSON.stringify(p.told.find(m => m.type === 'playing').links)), [], 'a new page says at once that nothing plays');
});

test('OndaCast\'s playing page and JioSaavn ids with a comma are known', () => {
  assert.equal(MediaSources.detect('https://ondacast.com/listen/station/jazz24').id, 'jazz24');
  assert.equal(MediaSources.detect('https://ondacast.com/fr/listen/station/jazz24').id, 'jazz24');
  assert.equal(MediaSources.detect('https://ondacast.com/listen/podcast/jazz'), null);
  assert.equal(MediaSources.detect('https://www.jiosaavn.com/song/casa/RF80ZUZ,BEM').id, 'RF80ZUZ,BEM');
});
