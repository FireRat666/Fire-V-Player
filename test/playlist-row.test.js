'use strict';
// The buttons of a playlist row: the host can take a video off the playlist with voting on too.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const Commands = require('../public/commands.js');

const { outputFiles } = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/playlist-panel/render-rows.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' });
const mod = { exports: {} };
vm.runInNewContext(outputFiles[0].text, { module: mod, exports: mod.exports, console, Commands, window: {}, URL, setTimeout: () => 0, clearTimeout() {}, localStorage: { getItem: () => null } });

function buttons(host, canVote, sent = [], at = 2) {
  const playlist = ['a', 'b', 'c', 'd'].map(link => ({ link, title: link, votes: 0 }));
  const slot = { row: {}, title: {}, by: {}, thumb: { SetStyles() {} }, votes: {}, buttons: [{}, {}, {}, {}, {}], actions: [], tips: [] };
  const panel = {
    cache: new Map(), rows: [], tr: t => t, setText(el, text) { if (el) el.text = text; }, display(el, on) { if (el) el.on = on; }, setStyle() {},
    core: { getId: () => null, player: { playlist }, sendMessage: m => { sent.push(m); return true; } }
  };
  mod.exports.fillPlaylistRow(panel, slot, playlist[at], at, { playlist, currentTrack: 0, canVote }, host);
  return { text: slot.buttons.filter(b => b.on).map(b => b.text).join(''), slot, sent };
}

test('the host has Remove whether or not voting is on, and nobody else has', () => {
  assert.equal(buttons(true, false).text, '▶▶|⬆⬇✕');
  assert.equal(buttons(true, false, [], 1).text, '▶⬆⬇✕', 'no Play Next on the one that is next');
  assert.equal(buttons(false, false).text, '');
  assert.equal(buttons(false, true).text, '▲▼');
  const voting = buttons(true, true);
  assert.equal(voting.text, '▶▲▼✕');
  voting.slot.actions[3]();
  assert.equal(voting.sent[0].path, Commands.REMOVE_PLAYLIST_ITEM);
  assert.equal(voting.sent[0].data.link, 'c');
});
