'use strict';
// The grid of sites (src/playlist-panel/sources.ts) and what Browse offers on each site's own
// pages (src/playlist-panel/browse.ts), with the script put on them (src/site-browser).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
const { SEARCH_SOURCES, BROWSE_SITES, SITE_SEARCHES } = bundle('src/playlist-panel/constants.ts');
const { SITES } = bundle('src/site-browser/constants.ts');

// A panel with only what Browse uses, recording what it offers and sends.
function browse(core = {}) {
  const sent = [];
  const mod = bundle('src/playlist-panel/browse.ts', {
    MediaSources, window: { MediaSources }, Commands: { RADIO_CHECK: 'radio-check' }
  });
  const panel = {
    core: { sendMessage: m => { sent.push(m); return true; }, player: { playlist: [] }, ...core },
    tr: (t, vars) => t.replace(/\{(\w+)\}/g, (_, k) => (vars || {})[k]),
    renderSoon() {}, setStatus() {}, destroyed: false
  };
  const page = (url, title, media) => {
    mod.onBrowseMessage(panel, { type: 'page', url, title, media });
    clearTimeout(panel.radioCheckTimer);
    const o = panel.browseOffer;
    return o ? [o.link, o.title, o.kind] : null;
  };
  return { panel, page, sent };
}

test('every source has an icon, and every one but a screen share a site to browse', () => {
  for (const [key, s] of Object.entries(SEARCH_SOURCES)) {
    const file = path.join(ROOT, 'public/assets/source-icons', `${s.icon || key}.png`);
    assert.equal(fs.readFileSync(file).toString('latin1', 1, 4), 'PNG', key);
    assert.equal(BROWSE_SITES.includes(key), key !== 'screen', key);
    if (key !== 'screen') assert.match(SITES[key].url, /^https:\/\//, key);
  }
  for (const key of SITE_SEARCHES) assert.match(SITES[key].search, /^https:\/\/.*=$/, key);
});

test("a video's, song's or station's own page is offered on every site", () => {
  const uuid = '01234567-89ab-cdef-0123-456789abcdef';
  for (const [url, title, link, name, kind] of [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1&t=3s', '(3) A Song - YouTube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'A Song', 'link'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'Short - YouTube', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'Short', 'link'],
    ['https://www.twitch.tv/some_one', 'some_one - Twitch', 'https://www.twitch.tv/some_one', 'some_one', 'link'],
    ['https://www.twitch.tv/videos/123?filter=all', 'A Stream - Twitch', 'https://www.twitch.tv/videos/123', 'A Stream', 'link'],
    ['https://vimeo.com/76979871', 'The Film on Vimeo', 'https://vimeo.com/76979871', 'The Film', 'link'],
    ['https://www.loc.gov/item/00694220/', 'Old Film | Library of Congress', 'https://www.loc.gov/item/00694220/', 'Old Film', 'link'],
    ['https://plus.nasa.gov/video/moon-base/#fullscreen-player', 'Moon Base | NASA+', 'https://plus.nasa.gov/video/moon-base/', 'Moon Base', 'link'],
    ['https://www.eso.org/public/videos/eso2110a/?lang', 'Fireworks | ESO', 'https://www.eso.org/public/videos/eso2110a/', 'Fireworks', 'link'],
    ['https://video.example.org/w/pAQiVCgv2CsLg79KKXUoMw?start=1s', 'Big - Buck Bunny - Blender Video', 'https://video.example.org/w/pAQiVCgv2CsLg79KKXUoMw', 'Big - Buck Bunny', 'link'],
    ['https://live.example.org/#owncast', 'Example TV', 'https://live.example.org/#owncast', 'Example TV', 'link'],
    ['https://streamable.com/moo?src=player', 'A Cow', 'https://streamable.com/moo', 'A Cow', 'link'],
    ['https://beatsaver.com/maps/1a2b', 'BeatSaver.com', 'https://beatsaver.com/maps/1a2b', 'Song', 'song'],
    ['https://audius.co/dj/a-song-1', 'A Song by DJ • Audius', 'https://audius.co/dj/a-song-1', 'A Song by DJ', 'song'],
    ['https://www.mixcloud.com/dj/a-show/', 'A Show by DJ | Mixcloud', 'https://www.mixcloud.com/dj/a-show/', 'A Show by DJ', 'song'],
    ['https://www.jiosaavn.com/song/demons/Qw9edk1hY0Y', 'Demons - Song Download from Night Visions @ JioSaavn', 'https://www.jiosaavn.com/song/demons/Qw9edk1hY0Y', 'Demons', 'song'],
    [`https://www.radio-browser.info/history/${uuid}`, 'radio-browser.info', `https://www.radio-browser.info/history/${uuid}`, 'Radio station', 'station'],
    ['https://somafm.com/groovesalad/', 'SomaFM: Groove Salad', 'https://somafm.com/groovesalad/', 'Groove Salad', 'station'],
    ['https://www.rcast.net/dir/2714427/isura-radio', 'Isura Radio', 'https://www.rcast.net/dir/2714427/isura-radio', 'Isura Radio', 'station'],
    ['https://ondacast.com/station/hr-info', 'HR Info | OndaCast', 'https://ondacast.com/station/hr-info', 'HR Info', 'station']
  ]) {
    const { page, sent } = browse();
    assert.deepEqual(page(url, title), [link, name, kind], url);
    assert.equal(sent.length, kind === 'station' ? 1 : 0, `${url}: the server is asked only about stations`);
  }
});

test("other pages offer nothing, and take a video's offer away", () => {
  const { page } = browse();
  for (const url of ['https://www.youtube.com/', 'https://www.youtube.com/results?search_query=x', 'https://www.youtube.com/@someone', 'https://www.youtube.com/playlist?list=PL1',
    'https://www.twitch.tv/directory/all', 'https://vimeo.com/watch', 'https://plus.nasa.gov/series/', 'https://www.eso.org/public/videos/search/', 'https://www.mixcloud.com/discover/house/',
    'https://www.jiosaavn.com/album/x/a', 'https://somafm.com/', 'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'https://evil.test/a.mp4']) {
    assert.ok(page('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'A - YouTube'));
    assert.equal(page(url, 'x'), null, url);
  }
});

test('Bilibili is offered only where titles for adults are allowed', () => {
  const url = 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&spm=x';
  assert.equal(browse().page(url, 'x'), null);
  assert.deepEqual(browse({ allowMature: true }).page(url, '标题_哔哩哔哩_bilibili'), ['https://www.bilibili.com/video/BV1xx411c7mD/?p=2', '标题', 'link']);
});

test('Internet Archive: films, albums and their songs, but not collections or books', () => {
  const { page } = browse();
  const url = 'https://archive.org/details/some_item';
  const title = 'Some Item : Someone : Free Download, Borrow, and Streaming : Internet Archive';
  assert.deepEqual(page(url, title, 'movies'), [url, 'Some Item : Someone', 'link']);
  assert.deepEqual(page(`${url}?tab=x`, title, ''), [url, 'Some Item : Someone', 'link']);
  assert.equal(page('https://archive.org/details/movies', 'x', 'collection'), null);
  assert.equal(page('https://archive.org/details/a_book', 'x', 'texts'), null);
  assert.deepEqual(page(url, title, 'audio'), [url, 'Some Item : Someone', 'album']);
  assert.deepEqual(page(`${url}/02%20Song.mp3`, title, 'audio'), ['https://archive.org/download/some_item/02%20Song.mp3', 'Some Item : Someone', 'link']);
});

test('a title that comes late changes the offer, not its token', () => {
  const { panel, page } = browse();
  const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  page(url, 'YouTube');
  assert.equal(panel.browseOffer.title, 'Video');
  const { token } = panel.browseOffer;
  page(url, 'A Song - YouTube');
  assert.deepEqual([panel.browseOffer.title, panel.browseOffer.token], ['A Song', token]);
});

test('the page script sends each page, a late title, and what an Archive item is', async () => {
  const { PAGE_SCRIPT } = bundle('src/site-browser/page-script.ts');
  const sent = [];
  let now = 0;
  let timers = [];
  let check;
  class El {}
  Object.defineProperty(El.prototype, 'volume', { configurable: true, get() { return 1; }, set() {} });
  El.prototype.play = () => {};
  const location = { href: 'https://archive.org/details/movies', hostname: 'archive.org', pathname: '/details/movies' };
  const document = { title: 'One', documentElement: {}, addEventListener() {}, querySelectorAll: () => [] };
  const asked = [];
  const sandbox = {
    location, document, HTMLMediaElement: El, JSON, Object, Math, Number, String, isFinite,
    MutationObserver: class { observe() {} }, Date: { now: () => now },
    setInterval: fn => { check = check || fn; }, clearInterval() {}, clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
    setTimeout: (fn, ms) => { const id = Math.random(); timers.push({ id, fn, ms }); return id; },
    fetch: async url => { asked.push(url); return { json: async () => ({ result: 'collection' }) }; },
    addEventListener() {}, O: { sendMessage: (_, json) => { const m = JSON.parse(json); if (m.type === 'page') sent.push(m); } }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(PAGE_SCRIPT, sandbox);
  const run = async () => { const due = timers; timers = []; due.forEach(t => t.fn()); await new Promise(r => setImmediate(r)); };
  await run();
  assert.deepEqual(asked, ['/metadata/movies/metadata/mediatype']);
  assert.deepEqual([sent.length, sent[0].media], [1, 'collection']);

  Object.assign(location, { href: 'https://www.youtube.com/watch?v=1', hostname: 'www.youtube.com', pathname: '/watch' });
  check();
  await run();
  assert.deepEqual([sent.length, sent[1].title, asked.length], [2, 'One', 1]);
  check(); // nothing changed
  assert.equal(sent.length, 2);
  now += 3000;
  document.title = 'Two';
  check();
  assert.deepEqual([sent.length, sent[2].title], [3, 'Two']);
  now += 20000; // a title that changes much later (a count, a ticker) isn't a new page
  document.title = 'Three';
  check();
  assert.equal(sent.length, 3);
});

test('an unlisted Vimeo video keeps the key it needs to play', () => {
  const { page } = browse();
  for (const [url, link] of [
    ['https://player.vimeo.com/video/123456?h=abcdef1234&app_id=1', 'https://vimeo.com/123456/abcdef1234'],
    ['https://vimeo.com/123456?h=abcdef1234&share=copy', 'https://vimeo.com/123456/abcdef1234'],
    ['https://vimeo.com/123456/abcdef1234?share=copy', 'https://vimeo.com/123456/abcdef1234'],
    ['https://vimeo.com/123456?share=copy', 'https://vimeo.com/123456']
  ]) {
    assert.equal(page(url, 'A Film on Vimeo')[0], link, url);
    assert.equal(MediaSources.detect(link).hash, /h=|\/abc/.test(url) ? 'abcdef1234' : '', url);
  }
});

test("Bilibili's pages in any language offer the video, by its plain link", () => {
  for (const lang of ['', 'en/', 'zh-Hans/', 'zh-Hant/', 'zh-cn/']) {
    const url = `https://www.bilibili.com/${lang}video/BV1upyeYwEZ7/?spm_id_from=333.337`;
    assert.deepEqual(browse({ allowMature: true }).page(url, '标题_哔哩哔哩_bilibili'), ['https://www.bilibili.com/video/BV1upyeYwEZ7/', '标题', 'link']);
  }
  assert.equal(browse({ allowMature: true }).page('https://www.bilibili.com/en/video/BV1upyeYwEZ7/', 'Big Buck Bunny_Bilibili')[1], 'Big Buck Bunny');
  assert.equal(MediaSources.detect('https://www.bilibili.com/read/video/BV1upyeYwEZ7/x'), null, 'not any first part');
});

test('what a site opens in a new tab or window opens in Browse\'s own', () => {
  const { PAGE_SCRIPT } = bundle('src/site-browser/page-script.ts');
  const open = (href, { active = true } = {}) => {
    const clicks = [], opened = [];
    const location = new URL(href);
    const sandbox = {
      console, Date, JSON, URL, location: { href: location.href, hostname: location.hostname, pathname: location.pathname, origin: location.origin },
      navigator: { userActivation: { isActive: active } }, setInterval() {}, clearTimeout() {}, setTimeout() {}, HTMLMediaElement: function () {},
      document: { title: '', body: {}, addEventListener: (type, fn) => { if (type === 'click') clicks.push(fn); }, querySelectorAll: () => [], documentElement: {} },
      addEventListener() {}, O: { sendMessage() {} }, open: (...args) => { opened.push(args[0]); return null; }
    };
    sandbox.window = sandbox;
    vm.runInNewContext(PAGE_SCRIPT, sandbox);
    return {
      /** Presses a link, and says where it opens then. */
      press(to, target = '_blank', extra = {}) {
        const u = new URL(to);
        const a = { href: u.href, protocol: u.protocol, pathname: u.pathname, target, hasAttribute: () => false, querySelectorAll: () => [], matches: () => true, getAttribute: () => to, ...extra };
        a.closest = s => (s === 'a[target]' ? a : null);
        clicks.forEach(fn => fn({ target: a, button: 0, preventDefault() {}, stopPropagation() {} }));
        return a.target;
      },
      window(to) { sandbox.window.open(to); return [sandbox.location.href, opened.length]; }
    };
  };
  const results = 'https://search.bilibili.com/all?keyword=x';
  const p = open(results);
  assert.equal(p.press('https://www.bilibili.com/zh-Hans/video/BV1upyeYwEZ7/'), '_self');
  assert.equal(p.press('https://www.bilibili.com/video/BV1upyeYwEZ7/', 'video'), '_self', 'a tab with a name too');
  assert.equal(p.press('https://www.bilibili.com/', '_top'), '_top');
  assert.equal(p.press('https://x.test/radio.pls'), '_blank', 'a radio app\'s file');
  assert.equal(p.press('https://x.test/a.html', '_blank', { hasAttribute: n => n === 'download' }), '_blank');
  assert.equal(open('https://owncast.directory/').press('https://live.example.org/'), '_self', 'each stream is on a site of its own');
  // The front page's search, asked for without "https:".
  assert.deepEqual(open('https://www.bilibili.com/').window('//search.bilibili.com/all?keyword=x'), [results, 0]);
  // An advert's window, one nobody pressed for, one with no address yet and a radio site's small player stay as they were.
  assert.deepEqual(open(results).window('https://ads.test/'), [results, 1]);
  assert.deepEqual(open(results, { active: false }).window('https://www.bilibili.com/'), [results, 1]);
  assert.deepEqual(open(results).window(''), [results, 1]);
  assert.deepEqual(open('https://www.internet-radio.com/').window('https://www.internet-radio.com/player/'), ['https://www.internet-radio.com/', 1]);
});
