'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPanel() {
  const sandbox = { window: { location: { search: '' } }, console, setTimeout, clearTimeout, URL, URLSearchParams, performance };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'playlist-panel.js'), 'utf8'), sandbox);
  return vm.runInContext('FirePlaylistPanel', sandbox);
}

const v = (x, y, z) => ({ x, y, z });

test('an older placement still on its way does not turn the panel after a newer one', async () => {
  const Panel = loadPanel();
  const turned = [], taken = [];
  const root = {
    SetLocalPosition: () => new Promise(resolve => taken.push(resolve)),
    SetLocalEulerAngles: async e => { turned.push(e.y); }
  };
  const panel = Object.assign(Object.create(Panel.prototype), { root, mover: {} });
  const older = panel.setLocal(root, v(1, 0, 0), v(0, 10, 0));
  const newer = panel.setLocal(root, v(2, 0, 0), v(0, 90, 0));
  taken[1]();
  assert.equal(await newer, true);
  taken[0](); // the older position answers last
  assert.equal(await older, false);
  assert.deepEqual(turned, [90]);
  assert.deepEqual(Array.from(panel.rootLocal.pos), [2, 0, 0]);
});

test('a newer placement whose position took but not its rotation keeps no rotation from the older one', async () => {
  const Panel = loadPanel();
  for (const olderTaken of [true, false]) {
    const calls = [];
    const root = {
      SetLocalPosition: () => new Promise((resolve, reject) => calls.push({ resolve, reject })),
      SetLocalEulerAngles: async () => { throw new Error('no'); }
    };
    const panel = Object.assign(Object.create(Panel.prototype), { root, mover: {} });
    panel.rootLocal = panel.poseOf([5, 0, 0], [0, 0, 0]);
    const q = Array.from(panel.rootLocal.q);
    const older = panel.setLocal(root, v(1, 0, 0), v(0, 10, 0)).catch(() => 'failed');
    const newer = panel.setLocal(root, v(2, 0, 0), v(0, 90, 0)).catch(() => 'failed');
    calls[1].resolve();
    assert.equal(await newer, 'failed');
    if (olderTaken) calls[0].resolve(); else calls[0].reject(new Error('no'));
    await older;
    assert.deepEqual(Array.from(panel.rootLocal.pos), [2, 0, 0]);
    assert.deepEqual(Array.from(panel.rootLocal.q), q);
  }
});

test('two placements that both stop short leave the pose kept as the one Unity has', async () => {
  const Panel = loadPanel();
  for (const olderTaken of [true, false]) {
    const calls = [], turned = [];
    const root = {
      SetLocalPosition: () => new Promise((resolve, reject) => calls.push({ resolve, reject })),
      SetLocalEulerAngles: async e => { turned.push(e.y); }
    };
    const panel = Object.assign(Object.create(Panel.prototype), { root, mover: {} });
    panel.rootLocal = panel.poseOf([5, 0, 0], [0, 0, 0]);
    const q = Array.from(panel.rootLocal.q);
    const older = panel.setLocal(root, v(1, 0, 0), v(0, 10, 0)).catch(() => 'failed');
    const newer = panel.setLocal(root, v(2, 0, 0), v(0, 90, 0)).catch(() => 'failed');
    if (olderTaken) calls[0].resolve(); else calls[0].reject(new Error('no'));
    assert.equal(await older, olderTaken ? false : 'failed');
    calls[1].reject(new Error('no'));
    assert.equal(await newer, 'failed');
    assert.deepEqual(turned, []);
    assert.deepEqual(Array.from(panel.rootLocal.pos), [olderTaken ? 1 : 5, 0, 0]);
    assert.deepEqual(Array.from(panel.rootLocal.q), q);
  }
});
