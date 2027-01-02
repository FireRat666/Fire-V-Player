'use strict';
// How fast the player arrives: its scripts are fetched together while the scene loads, a browser
// keeps the ones its address names the build of, and YouTube.js gets ready without YouTube's
// player script.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const buildStamp = require('../server/build-stamp.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const BUILD = '2027-01-01 (aaaaaaa)';
const tick = () => new Promise(r => setTimeout(r, 15));

/** A page whose scene isn't loaded until `unity()` is called. */
function page({ attrs = {}, snippet, sdk = true } = {}) {
  const made = [];
  const on = {};
  let unity;
  const element = tag => ({ tag, attrs: {}, on: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, fn) { this.on[k] = fn; } });
  const add = el => {
    made.push(el);
    if (el.tag !== 'script') return;
    const name = new URL(el.attrs.src).pathname.slice(1);
    setTimeout(() => {
      if (name === 'base-player.js') vm.runInContext(buildStamp.stamp(fs.readFileSync(path.join(PUBLIC, name), 'utf8'), BUILD), sandbox);
      else sandbox.FireVPlayer.builds[name.replace(/\.js$/, '')] = BUILD;
      el.on.load();
    }, 1);
  };
  const BS = { BanterScene: { GetInstance: () => ({ unityLoaded: false, On(type, fn) { unity = fn; } }) } };
  const sandbox = {
    URL, URLSearchParams, Promise,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn, ms) => (ms > 7000 ? setTimeout(fn, ms).unref() : setTimeout(fn, ms)), clearTimeout,
    location: { href: 'https://world.test/', protocol: 'https:' },
    addEventListener(k, fn) { on[k] = (on[k] || []).concat(fn); },
    document: { createElement: element, body: { appendChild: add } }
  };
  sandbox.window = sandbox;
  if (sdk) sandbox.BS = BS;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(PUBLIC, 'playlist-player.js'), 'utf8'), sandbox);
  sandbox.FireVPlayer.startPlaylistPlayer({ src: 'https://player.test/snippet.js', snippet, getAttribute: k => attrs[k] || null });
  return {
    early: () => made.filter(e => e.tag === 'link' && e.attrs.rel === 'preload' && e.attrs.as === 'script').map(e => e.attrs.href),
    ran: () => made.filter(e => e.tag === 'script').map(e => e.attrs.src),
    unity: () => unity(),
    sdk() { sandbox.BS = BS; on['bs-loaded'].forEach(fn => fn()); }
  };
}
const at = name => `https://player.test/${name}.js?v=${encodeURIComponent(BUILD)}`;
const FIRST = ['config', 'core', 'commands', 'media-sources', 'native-video'].map(at);
const TOASTIFY = 'https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.js';

test('the scripts are fetched while the scene loads, by the addresses they then load from', async () => {
  const p = page({ snippet: {} });
  await tick();
  assert.deepEqual(p.early(), [...FIRST, TOASTIFY, at('youtube-native'), at('i18n'), at('playlist-panel')]);
  assert.equal(p.ran().length, 1, 'nothing but base-player.js runs before the scene is there');
  assert.match(p.ran()[0], /^https:\/\/player\.test\/base-player\.js\?r=\d+$/);
  p.unity();
  await tick();
  assert.equal(p.ran()[1], at('config'), 'the same address, so it is not fetched twice');
});

test('a script tag without YouTube on the world\'s player, and a snippet with it off, don\'t fetch that file', async () => {
  for (const opts of [{}, { snippet: {}, attrs: { 'youtube-native': 'false' } }]) {
    const p = page(opts);
    await tick();
    assert.ok(!p.early().includes(at('youtube-native')));
    assert.ok(p.early().includes(at('playlist-panel')));
  }
  const p = page({ attrs: { 'youtube-native': 'true' } });
  await tick();
  assert.ok(p.early().includes(at('youtube-native')));
});

test('a page that isn\'t a world doesn\'t fetch the panel', async () => {
  const p = page({ sdk: false });
  await tick();
  assert.deepEqual(p.early(), [...FIRST, TOASTIFY]);
  p.sdk();
  assert.ok(p.early().includes(at('playlist-panel')), 'it is one after all');
});

test('a browser keeps a script whose address names this build, on a deployed server only', () => {
  const before = process.env.RENDER_GIT_COMMIT;
  try {
    const ask = query => buildStamp.cacheControl({ query }, BUILD);
    delete process.env.RENDER_GIT_COMMIT;
    assert.equal(ask({ v: BUILD }), 'no-cache', 'files may change without a new build here');
    process.env.RENDER_GIT_COMMIT = 'aaaaaaa';
    assert.match(ask({ v: BUILD }), /max-age=\d{6,}, immutable/);
    assert.equal(ask({}), 'no-cache');
    assert.equal(ask({ v: '2026-12-31 (bbbbbbb)' }), 'no-cache', 'another build: this answer is not it');
    assert.equal(ask({ v: BUILD, r: '1' }), 'no-cache', 'asked for afresh');
    assert.equal(ask({ v: [BUILD, BUILD] }), 'no-cache');
    assert.equal(buildStamp.cacheControl({ query: { v: '' } }, ''), 'no-cache', 'the build is not known');
  } finally {
    if (before === undefined) delete process.env.RENDER_GIT_COMMIT;
    else process.env.RENDER_GIT_COMMIT = before;
  }
});
