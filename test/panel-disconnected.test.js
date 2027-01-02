'use strict';
// While it isn't connected the panel says so, whatever was pressed, instead of "Added" or a search
// counting up to an answer that can't come.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const Commands = require('../public/commands.js');

function bundle() {
  const { outputFiles } = esbuild.buildSync({
    stdin: {
      contents: "export { doSearch } from './src/playlist-panel/search'; export { addVideo } from './src/playlist-panel/actions-add';",
      resolveDir: path.join(__dirname, '..'), loader: 'ts'
    },
    bundle: true, write: false, format: 'cjs', platform: 'node'
  });
  const module = { exports: {} };
  const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  vm.runInNewContext(outputFiles[0].text, { module, exports: module.exports, console: { log() {}, warn() {} }, Commands, localStorage, window: {}, setInterval, clearInterval, setTimeout, clearTimeout, URL });
  return module.exports;
}
const { doSearch, addVideo } = bundle();
const NOT_CONNECTED = 'Not connected to the server. Reconnecting...';

function panel(connected) {
  return {
    status: '', searchTimer: null, searchId: 0, searchSource: 'youtube', searchQuery: 'a song', recentSearches: [], recentKey: 'r', searchCacheKey: 's',
    core: { player: { playlist: [] }, params: {}, getId: () => null, getPlaylistId: () => null, sendMessage: () => connected },
    setStatus(text) { this.status = text; }, tr: t => t, render() {}, renderSoon() {}
  };
}

test('not connected, adding a video and searching say so', async () => {
  const p = panel(false);
  addVideo(p, { link: 'l', title: 'Song' });
  await Promise.resolve();
  assert.equal(p.status, NOT_CONNECTED);
  p.status = '';
  doSearch(p);
  await Promise.resolve();
  assert.equal(p.status, NOT_CONNECTED);
  assert.equal(p.searchTimer, null, 'no counting up');
});

test('connected, they go on as before', async () => {
  const p = panel(true);
  addVideo(p, { link: 'l', title: 'Song' });
  await Promise.resolve();
  assert.equal(p.status, 'Added "Song"');
  doSearch(p);
  await Promise.resolve();
  assert.equal(p.status, 'Searching...');
  assert.notEqual(p.searchTimer, null);
  clearInterval(p.searchTimer);
});
