'use strict';
// A site that often doesn't work (Monochrome) says so on Search while it's the one picked.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const { outputFiles } = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/playlist-panel/sources.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' });
const mod = { exports: {} };
vm.runInNewContext(outputFiles[0].text, { module: mod, exports: mod.exports, console, window: {}, localStorage: { getItem: () => null }, URL });

test('Monochrome warns while it is picked on Search, and the other sites do not', () => {
  const shown = (searchSource, tab, sourceGridOpen) => {
    const panel = {
      tab, searchSource, sourceGridOpen, sourceWarning: {}, tr: (t, v) => t.replace('{site}', v.site),
      setText(el, text) { if (el) el.text = text; }, display(el, on) { if (el) el.on = on; }, setStyle() {}
    };
    mod.exports.showSearchSource(panel);
    return panel.sourceWarning;
  };
  const warned = shown('monochrome', 'search');
  assert.equal(warned.on, true);
  assert.match(warned.text, /^⚠ Monochrome is unreliable/);
  assert.equal(shown('monochrome', 'playlist').on, false, 'not on the other tabs');
  assert.equal(shown('monochrome', 'search', true).on, false, 'nor over the grid of sites, which needs the room');
  assert.equal(shown('audius', 'search').on, false);
});
