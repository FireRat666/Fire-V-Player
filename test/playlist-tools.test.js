'use strict';
// Repeat, Play Next, and saving the room's playlist for a while, with the whole server app (its
// database and YouTube stubbed), and Find in the playlist, in the panel.

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const at = p => path.join(__dirname, '..', 'server', p);
const stub = (file, exports) => {
  const m = new Module(file);
  m.exports = exports;
  m.loaded = true;
  require.cache[require.resolve(file)] = m;
};
const saved = new Map();
stub(at('db.js'), { initializeDatabase: () => new Promise(() => {}) }); // never starts listening
stub(at('models/index.js'), { PlayerState: { findByPk: async id => saved.get(id) || null, upsert: async r => { saved.set(r.instanceId, JSON.parse(JSON.stringify(r))); } }, sequelize: { query: async () => [] } });
const lists = require(at('lists.js'));
const video = k => ({ link: `https://www.youtube.com/watch?v=${k.repeat(11)}`, title: k, duration: 60000 });
lists.loadAny = async () => ({ title: 'Default', items: ['a', 'b', 'c', 'd'].map(video), skipped: 0 });
const app = require(at('app.js'));
app.dbConnected = true;

const quiet = {};
test.before(() => { for (const k of ['log', 'warn', 'error']) { quiet[k] = console[k]; console[k] = () => {}; } });
test.after(() => {
  Object.assign(console, quiet);
  for (const p of Object.values(app.videoPlayers)) [p.takeoverTimeout, p.deleteTimeout, p.saveStateTimeout].forEach(clearTimeout);
});

const LIST = 'PL' + 'x'.repeat(32);
const settle = () => new Promise(r => setTimeout(r, 10));
const say = async (ws, path, data) => { await app.parseMessage({ path, data, u: ws.who }, ws); await settle(); };
async function join(room, id) {
  const ws = { sent: [], readyState: 1, who: { id, name: id }, send(p) { this.sent.push(JSON.parse(p)); } };
  await say(ws, 'instance', room);
  await say(ws, 'set-ws-type', 'space');
  return ws;
}
async function room(name) {
  const host = await join(name, 'host');
  await say(host, 'from-playlist', { id: LIST, shouldClear: true });
  return { host, guest: await join(name, 'guest'), p: app.videoPlayers[name] };
}
const last = (ws, path) => ws.sent.filter(m => m.path === path).pop();
const titles = p => p.playlist.map(v => v.title).join('');
/** The playing video ends. */
async function end(p) {
  p.paused = false;
  p.readyGate = null;
  p.lastStartTime = Date.now() / 1000 - 60.5;
  await app.tickAllInstances();
}

test('on repeat the playing video starts again until the host turns it off, with voting on too', async () => {
  const { host, guest, p } = await room('repeat');
  await say(guest, 'set-repeat', true);
  assert.ok(!p.repeat, "only the host's");
  await say(host, 'set-repeat', true);
  assert.deepEqual(last(guest, 'repeat-changed').data, { repeat: true });
  await end(p);
  assert.equal(p.currentTrack, 0);
  assert.equal(last(guest, 'track-changed').data.newTrackIndex, 0);
  assert.ok(Date.now() / 1000 - p.lastStartTime < 5, 'from its start');
  await say(host, 'set-track', { index: 2 });
  await end(p);
  assert.equal(p.currentTrack, 2, 'the host may pick another, which repeats');
  p.canVote = true;
  await end(p);
  assert.equal(titles(p), 'abcd', 'voting takes it out of the playlist only once it has gone by');
  p.canVote = false;
  await say(host, 'set-repeat', false);
  await end(p);
  assert.equal(p.currentTrack, 3);
});

test('someone joining is told of Repeat, it is saved, and a new playlist ends it', async () => {
  const { host, p } = await room('repeat-saved');
  await say(host, 'set-repeat', true);
  assert.equal(last(await join('repeat-saved', 'late'), 'playback-update').data.video.repeat, true);
  await app._performSave('repeat-saved');
  assert.equal(saved.get('repeat-saved').playerData.repeat, true);
  await say(host, 'clear-playlist');
  assert.equal(p.repeat, false);
  assert.deepEqual(last(host, 'repeat-changed').data, { repeat: false });
});

test('Play Next moves a video to right after the playing one, from either side of it', async () => {
  const { host, guest, p } = await room('next');
  await say(host, 'set-track', { index: 1 });
  const next = (ws, k) => say(ws, 'move-playlist-item', { url: video(k).link, next: true });
  await next(guest, 'd');
  assert.equal(titles(p), 'abcd', "only the host's");
  await next(host, 'd');
  assert.equal(titles(p), 'abdc');
  await next(host, 'a');
  assert.equal(titles(p), 'badc');
  assert.equal(p.playlist[p.currentTrack].title, 'b', 'the same video plays on');
  await next(host, 'b');
  assert.equal(titles(p), 'badc', 'not the playing one');
  await say(host, 'set-track', { index: 3 });
  await next(host, 'b');
  assert.equal(titles(p), 'adcb', 'after the last one');
  const moved = last(guest, 'item-moved').data;
  assert.deepEqual(moved, { oldIndex: 0, newIndex: 3, newCurrentTrack: 2 });
});

test('the host saves the playlist to Lists for a while: everyone sees it, and a host loads or removes it', async () => {
  const { host, guest, p } = await room('keep');
  p.playlist.push({ link: 'https://vimeo.com/76979871', title: 'film', duration: 1000, thumbnail: 'https://i.vimeocdn.com/p.jpg', user: null, votes: 0 });
  await say(guest, 'save-list', { playlist: true });
  assert.equal(p.lists.length, 0, "only the host's, though anyone may add");
  await say(host, 'save-list', { playlist: true });
  const [list] = last(guest, 'lists-updated').data.lists;
  assert.equal(list.count, 5);
  assert.ok(!JSON.stringify(last(guest, 'lists-updated').data).includes('vimeo'), 'its videos are not sent with the lists');
  assert.match(last(host, 'error').data.message, /any host can remove it.*a week/);

  await say(host, 'clear-playlist');
  await say(guest, 'list-preview', { id: list.link });
  const seen = last(guest, 'list-preview-result').data;
  assert.equal(seen.items.map(v => v.title).join(''), 'abcdfilm');
  assert.match(seen.items[0].thumbnail, /ytimg/);
  assert.equal(seen.items[4].thumbnail, 'https://i.vimeocdn.com/p.jpg');
  await say(host, 'from-playlist', { id: list.link, shouldClear: true });
  assert.equal(titles(p), 'abcdfilm');

  // It's in the room's saved record, and another room doesn't have it.
  await app._performSave('keep');
  assert.equal(saved.get('keep').playerData.listVideos[list.id].length, 5);
  const other = await join('elsewhere', 'host');
  await say(other, 'list-preview', { id: list.link });
  assert.match(last(other, 'list-preview-result').data.error, /isn't here any more/);

  await say(guest, 'remove-list', { id: list.id });
  assert.equal(p.lists.length, 1, 'not for someone who is not the host');
  await say(host, 'remove-list', { id: list.id });
  assert.equal(p.lists.length, 0);
  assert.deepEqual(p.listVideos, {});
});

test('three playlists are kept at most, and a new host can remove what the last one saved', async () => {
  const { host, guest, p } = await room('few');
  for (let k = 0; k < 4; k++) await say(host, 'save-list', { playlist: true });
  assert.equal(p.lists.length, 3);
  assert.match(last(host, 'error').data.message, /already has 3 saved playlists/);
  await say(guest, 'take-over');
  await say(guest, 'remove-list', { id: p.lists[0].id });
  assert.equal(p.lists.length, 2);
});

// ------------------------------------------------------------------ the panel
const bundle = esbuild.buildSync({ stdin: { contents: "export * from './src/playlist-panel/actions-pages'; export { renderRows } from './src/playlist-panel/render-list';", resolveDir: path.join(__dirname, '..'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text;
const mod = { exports: {} };
vm.runInNewContext(bundle, { module: mod, exports: mod.exports, console, Commands: require('../public/commands.js'), window: { user: { id: 'host' } }, URL, setTimeout: () => 0, clearTimeout() {}, localStorage: { getItem: () => null } });
const { toggleFind, findFor, shownItems, tabStart, setTab, renderRows } = mod.exports;

function panelWith(playlist, waiting = []) {
  const text = el => { const e = { on: false }; return Object.assign(e, el); };
  const rows = Array.from({ length: 3 }, () => ({ row: text(), title: text(), sub: text(), meta: text(), votes: text(), thumb: { SetStyles() {} }, buttons: Array.from({ length: 5 }, () => text()), actions: [], tips: [] }));
  return {
    tab: 'playlist', page: 40, searchPage: 0, listsPage: 0, rows, cache: new Map(), sent: [], listCol: null, findField: {},
    tr: (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => v[k]), render() {}, setStatus() {}, setStyle() {},
    setText(el, t) { if (el) el.text = t; }, display(el, on) { if (el) el.on = on; },
    core: { getId: () => null, player: { playlist, waiting, currentTrack: 0 }, sendMessage(m) { mod.sent = m; return true; } }
  };
}

test('Find shows the videos with every word, from their title or who added them, and keeps the page there was', () => {
  const by = name => ({ id: name, name });
  const list = [
    { link: '1', title: 'Déjà Vu', user: by('Ann') }, { link: '2', title: 'Blue Monday', user: by('Ben') },
    { link: '3', title: 'Monday Blues', user: by('Ann') }, { link: '4', title: 'Friday', user: by('Ann') }
  ];
  const panel = panelWith(list, [{ id: 'x', name: 'Cat', v: { link: '5', title: 'Blue Moon' } }]);
  const found = q => { findFor(panel, q); return shownItems(panel).map(v => (v.v || v).link).join(''); };
  toggleFind(panel, true);
  assert.equal(tabStart(panel), 0);
  assert.equal(found(''), '12345', 'all of them until something is typed');
  assert.equal(found('DEJA'), '1');
  assert.equal(found('monday blue'), '23');
  assert.equal(found('ann monday'), '3');
  assert.equal(found('blue cat'), '5', 'one waiting for the host too');
  assert.equal(found('nothing'), '');

  // A found video keeps its own place, for its number and its buttons.
  findFor(panel, 'ann monday');
  const shown = shownItems(panel);
  renderRows(panel, panel.core.player, list, [], shown, true, false, false);
  assert.equal(panel.rows[0].title.text, '3. Monday Blues');
  assert.deepEqual(panel.rows.map(r => r.row.on), [true, false, false]);
  assert.equal(panel.rows[0].buttons.filter(b => b.on).map(b => b.text).join(' '), '▶ ▶| ⬆ ⬇ ✕');

  toggleFind(panel, false);
  assert.equal(shownItems(panel).length, 5);
  assert.equal(tabStart(panel), 40);
  toggleFind(panel, true);
  setTab(panel, 'search');
  assert.equal(panel.findOpen, false);
});
