'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('an older placement still on its way does not turn the panel after a newer one', async () => {
  const sandbox = { window: { location: { search: '' } }, console, setTimeout, clearTimeout, URL, URLSearchParams, performance };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'playlist-panel.js'), 'utf8'), sandbox);
  const Panel = vm.runInContext('FirePlaylistPanel', sandbox);
  const turned = [], taken = [];
  const root = {
    SetLocalPosition: () => new Promise(resolve => taken.push(resolve)),
    SetLocalEulerAngles: async e => { turned.push(e.y); }
  };
  const panel = Object.assign(Object.create(Panel.prototype), { root, mover: {} });
  const v = (x, y, z) => ({ x, y, z });
  const older = panel.setLocal(root, v(1, 0, 0), v(0, 10, 0));
  const newer = panel.setLocal(root, v(2, 0, 0), v(0, 90, 0));
  taken[1]();
  assert.equal(await newer, true);
  taken[0](); // the older position answers last
  assert.equal(await older, false);
  assert.deepEqual(turned, [90]);
  assert.deepEqual(Array.from(panel.rootLocal.pos), [2, 0, 0]);
});
