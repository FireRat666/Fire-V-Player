'use strict';
// Lyrics and captions on the world's second screens (src/native-video/second-words.ts).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };

function load() {
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'src', 'native-video', 'second-words.ts')], bundle: true, format: 'cjs', write: false
  });
  const module = { exports: {} };
  const made = [];
  class V { constructor(x, y, z) { Object.assign(this, { x, y, z }); } }
  class UI {
    constructor(size) { this.size = size; this.labels = []; }
    SetBackgroundColor() {}
    async CreateVisualElement() { return { SetStyles() {} }; }
    async CreateLabel() { const l = { text: '', SetStyles() {} }; this.labels.push(l); return l; }
  }
  const core = {
    secondScreens: new Set(),
    makeObject: async (name, opts) => {
      const go = { name, opts, active: true, destroyed: false, AddComponent: async ui => { go.ui = ui; return ui; }, SetActive: on => { go.active = on; }, GetBounds: async () => ({ size: opts.parent.panelBounds }) };
      made.push(go);
      return go;
    },
    destroyObject: go => { go.destroyed = true; }
  };
  vm.runInNewContext(outputFiles[0].text, {
    module, exports: module.exports, window: {}, console: { log() {}, warn(...a) { throw new Error(a.join(' ')); } }, setTimeout: () => 0, clearTimeout() {},
    BS: { UI, Vector2: V, Vector3: V, Vector4: V, CT: { BanterPlane: 43 } }
  });
  const s = { core, destroyed: false, lyricsKey: '\n', captionText: '' };
  const tick = async () => { module.exports.updateSecondWords(s); await settle(); module.exports.updateSecondWords(s); await settle(); };
  const words = go => go.ui.labels.map(l => l.text);
  return { s, core, made, tick, words, remove: () => module.exports.removeSecondWords(s) };
}
const plane = (width, height, scale) => ({ gameObject: { name: 'plane', transform: { localScale: scale }, GetComponent: () => ({ width, height }) } });
// A mesh from Unity, with its size in the world and that of a flat 1 by 1 panel under it.
const mesh = (name, scale, size, panel) => ({ gameObject: { name, transform: { localScale: scale }, GetComponent: () => null, GetBounds: async () => ({ size }), panelBounds: panel } });

test('every second screen has the words the player has, made once there are some', async () => {
  const t = load();
  t.core.secondScreens.add(plane(2, 1.125, { x: 4, y: 4, z: 1 }));
  t.core.secondScreens.add(mesh('quad', { x: 3.2, y: 1.8, z: 1 }, { x: 3.2, y: 1.8, z: 0 }, { x: 3.2, y: 1.8, z: 0 }));
  await t.tick();
  assert.equal(t.made.length, 0);
  t.s.lyricsKey = 'one\ntwo';
  await t.tick();
  assert.equal(t.made.length, 2);
  for (const go of t.made) {
    const { ui, opts } = go;
    assert.deepEqual(t.words(go), ['one', 'two', '']);
    assert.ok(Math.abs(ui.size.y / ui.size.x - 9 / 16) < 0.001); // so the letters aren't stretched
    const wide = opts.parent.name === 'plane' ? 2 : 1;
    assert.ok(Math.abs((ui.size.x / 100) * opts.scale.x - wide) < 1e-9); // as wide as its screen
  }
  t.s.lyricsKey = '\n';
  await t.tick();
  assert.deepEqual(t.made.map(go => go.active), [false, false]);
  t.s.captionText = 'said';
  await t.tick();
  assert.deepEqual(t.made.map(t.words), [['', '', 'said'], ['', '', 'said']]);
  assert.deepEqual([t.made.length, t.made[0].active], [2, true]);
});

test('a screen that is not a flat rectangle gets none, and is not tried again', async () => {
  const t = load();
  t.core.secondScreens.add(mesh('ball', { x: 2, y: 2, z: 2 }, { x: 2, y: 2, z: 2 }, { x: 2, y: 2, z: 0 }));
  t.s.lyricsKey = 'one\n';
  await t.tick();
  await t.tick();
  assert.deepEqual(t.made.map(go => go.destroyed), [true]);
});

test('the words go with the player\'s screen, even ones still being made', async () => {
  const t = load();
  t.core.secondScreens.add(plane(2, 1.125, { x: 1, y: 1, z: 1 }));
  t.s.lyricsKey = 'one\n';
  await t.tick();
  t.remove();
  assert.equal(t.made[0].destroyed, true);
  const u = load();
  u.core.secondScreens.add(plane(2, 1.125, { x: 1, y: 1, z: 1 }));
  u.s.lyricsKey = 'one\n';
  const going = u.tick();
  u.s.destroyed = true;
  u.remove();
  await going;
  assert.ok(u.made.every(go => go.destroyed));
});

test('screens that cannot have words, or are gone, take no place from those that can', async () => {
  const t = load();
  const ball = n => mesh(`ball${n}`, { x: 2, y: 2, z: 2 }, { x: 2, y: 2, z: 2 }, { x: 2, y: 2, z: 0 });
  for (let n = 0; n < 9; n++) t.core.secondScreens.add(ball(n));
  const flat = Array.from({ length: 9 }, () => plane(2, 1.125, { x: 1, y: 1, z: 1 }));
  flat.forEach(p => t.core.secondScreens.add(p));
  t.s.lyricsKey = 'one\n';
  await t.tick();
  await t.tick();
  await t.tick();
  const up = () => t.made.filter(go => !go.destroyed && !go.opts.parent.destroyed);
  assert.deepEqual(up().map(t.words), Array(8).fill(['one', '', ''])); // still at most 8
  assert.equal(t.made.filter(go => go.destroyed).length, 9); // each tried once
  up()[0].opts.parent.destroyed = true;
  await t.tick();
  assert.equal(up().length, 8);
});
