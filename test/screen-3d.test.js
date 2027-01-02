'use strict';
// The snippet's optional 3D screen (public/screen-3d.js, from src/screen-3d/): the built file is current, and the
// snippet fetches and starts it for screen-3d="true" only, after the player.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');

test('committed public/screen-3d.js matches a fresh build of src/screen-3d/', async () => {
  const fresh = await buildTarget(TARGETS.find(t => t.name === 'screen-3d'), { write: false });
  assert.strictEqual(read('screen-3d.js'), fresh, 'public/screen-3d.js is out of date; run `npm run build`');
});

/** Runs the snippet with these settings, and says what it fetched and did. */
async function run(attrs, { failScreen } = {}) {
  const did = [];
  const el = { getAttribute: k => (k in attrs ? attrs[k] : k === 'name' ? 'fire-v-player' : null) };
  const win = {};
  const sandbox = {
    window: win, URL, URLSearchParams, Date, location: { href: 'https://world.example/', search: '' },
    console: { log() {}, warn() {}, error: m => did.push(`error ${m.split('?')[0]}`) },
    document: {
      readyState: 'complete', currentScript: { src: 'https://own.example/snippet.js' }, querySelectorAll: () => [el],
      createElement: () => ({ on: {}, setAttribute(k, v) { this[k] = v; }, addEventListener(type, f) { this.on[type] = f; } }),
      body: {
        appendChild(s) {
          const url = s.src.split('?')[0];
          did.push(url);
          if (url.endsWith('/playlist-player.js')) win.FireVPlayer = Object.assign(win.FireVPlayer || {}, { startPlayer() { did.push('player'); } });
          else if (failScreen) return s.on.error();
          else win.FireVPlayer.startScreen3d = snippet => did.push(snippet === el ? 'screen' : 'wrong element');
          s.on.load();
        }
      }
    }
  };
  vm.runInNewContext(read('snippet.js'), sandbox);
  await new Promise(r => setTimeout(r, 20));
  return did;
}

test('no 3D screen, and nothing fetched for it, unless screen-3d is true', async () => {
  for (const attrs of [{}, { 'screen-3d': '' }, { 'screen-3d': 'false' }]) {
    assert.deepStrictEqual(await run(attrs), ['https://own.example/playlist-player.js', 'player']);
  }
});

test('screen-3d="true" starts it after the player, from the same server, in both modes', async () => {
  for (const attrs of [{ 'screen-3d': 'true' }, { 'screen-3d': ' True ', karaoke: 'true' }]) {
    assert.deepStrictEqual(await run(attrs), ['https://own.example/playlist-player.js', 'player', 'https://own.example/screen-3d.js', 'screen']);
  }
});

test('the player still starts if the 3D screen cannot be fetched', async () => {
  const did = await run({ 'screen-3d': 'true' }, { failScreen: true });
  assert.ok(did.includes('player'));
  assert.ok(!did.includes('screen'));
});

test('a page that loads screen-3d.js twice still gets one screen', async () => {
  let made = 0;
  const win = { addEventListener() {}, FireRatSnippets: { ready: { then: f => { made++; return { catch() {} }; } } } };
  const sandbox = vm.createContext({ window: win, console });
  const el = {};
  for (let i = 0; i < 2; i++) {
    vm.runInContext(read('screen-3d.js'), sandbox);
    win.FireVPlayer.startScreen3d(el);
  }
  assert.strictEqual(made, 1);
});
