'use strict';
// Streamable clips: their links, what the server looks up (server/streamable.js), and Streamable's
// own player run by messages (src/media-players/streamable-source.ts).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');

const file = path.join(__dirname, '..', 'server', 'streamable.js');
const LINK = 'https://streamable.com/moo';
const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; });

test("a clip's link is told from Streamable's other pages", () => {
  for (const link of [LINK, `${LINK}?src=player`, 'https://www.streamable.com/moo/', 'https://streamable.com/e/moo?autoplay=1', 'https://streamable.com/o/moo']) {
    const m = MediaSources.detect(link);
    assert.deepEqual([m && m.type, m && m.id], ['streamable', 'moo'], link);
    assert.equal(MediaSources.isTrusted(m), true);
    assert.equal(MediaSources.needsRating(m), false);
  }
  for (const link of ['https://streamable.com/', 'https://streamable.com/login', 'https://streamable.com/moo/edit', 'https://streamable.com/e/', 'https://streamable.com/Moo-1', 'https://streamable.com.evil.test/moo']) {
    assert.equal(MediaSources.detect(link), null, link);
  }
});

test('a clip gets its title, length and picture, and says why it has none', async () => {
  const look = async (body, status = 200) => {
    delete require.cache[file];
    global.fetch = async url => {
      assert.equal(url, 'https://api.streamable.com/videos/moo');
      return { ok: status === 200, status, json: async () => body };
    };
    return require(file).resolveLink('https://streamable.com/e/moo');
  };
  const clip = { status: 2, title: ' A  Cow ', thumbnail_url: '//cdn-cf-east.streamable.com/image/moo.jpg?Expires=1', files: { mp4: { duration: 13.35 }, original: { duration: 0 } } };
  assert.deepEqual(await look(clip), { title: 'A Cow', thumbnail: 'https://cdn-cf-east.streamable.com/image/moo.jpg?Expires=1', duration: 13350, link: LINK });
  const old = await look({ status: 2, title: '', thumbnail_url: 'https:https://cdn-cf-west.streamable.com/image/a.jpg', files: { mp4: { duration: '0' } } });
  assert.deepEqual([old.title, old.duration, old.thumbnail], ['Streamable clip', 0, 'https://cdn-cf-west.streamable.com/image/a.jpg']);
  assert.equal((await look({ ...clip, thumbnail_url: 'https://elsewhere.test/a.jpg' })).thumbnail, '');
  await assert.rejects(look(null, 404), /isn't on Streamable/);
  await assert.rejects(look(null, 503), /Couldn't reach Streamable/);
  await assert.rejects(look({ ...clip, status: 1 }), /still getting that clip ready/);
  await assert.rejects(look({ ...clip, status: 3 }), /can't be played/);
});

/** The adapter with a made-up page: `told` is what its player was told, `say` what its player says. */
function player(extra = {}) {
  const told = [], listeners = [], timers = [], lengths = [], clicks = [];
  const clock = { at: 0 };
  const frameWindow = { postMessage: (m, origin) => { const d = JSON.parse(m); assert.deepEqual([origin, d.context], ['https://streamable.com', 'player.js']); told.push('value' in d ? [d.method, d.value] : d.method); } };
  const el = tag => ({ tag, style: {}, addEventListener() {}, remove() { this.gone = true; }, contentWindow: frameWindow });
  const window = { addEventListener: (type, fn) => listeners.push(fn), removeEventListener: (type, fn) => listeners.splice(listeners.indexOf(fn), 1) };
  const module = { exports: {} };
  vm.runInNewContext(esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/media-players/streamable-source.ts')], bundle: true, write: false, format: 'cjs' }).outputFiles[0].text, {
    module, exports: module.exports, console, window, document: { createElement: el }, performance: { now: () => clock.at }, JSON,
    setInterval: (fn, ms) => { timers.push([fn, ms]); return timers.length; }, clearInterval() {}, setTimeout: (fn, ms) => { timers.push([fn, ms]); return timers.length; }, clearTimeout() {}
  });
  const s = new module.exports.StreamableSource({ container: { appendChild() {} }, start: 0, volume: 40, muted: false, link: LINK, onError() {}, onDuration: d => lengths.push(d), requestClick: () => clicks.push(1), ...extra }, { type: 'streamable', id: 'moo' });
  const say = (event, value, from = {}) => listeners.slice().forEach(fn => fn({ origin: 'https://streamable.com', source: frameWindow, data: JSON.stringify({ context: 'player.js', event, value }), ...from }));
  return { s, say, told, timers, lengths, clicks, clock, listeners, take: () => told.splice(0) };
}

test("Streamable's own player follows the room", () => {
  const p = player({ start: 4 });
  const { s, say, take, clock } = p;
  assert.equal(s.frame.src, 'https://streamable.com/e/moo');
  say('ready', null, { origin: 'https://evil.test' });
  say('ready', null, { source: {} });
  assert.deepEqual([take(), s.state()], [[], -1]); // nothing until its own player is ready
  say('ready');
  assert.deepEqual(take(), [['addEventListener', 'timeupdate'], ['setLoop', false], ['setVolume', 40], 'unmute', ['setCurrentTime', 4], 'play']);
  say('timeupdate', { seconds: 4, duration: 38.5 }); // it's there, but still loading
  say('getPaused', false);
  assert.equal(s.state(), 2);
  say('timeupdate', { seconds: 4.25, duration: 38.5 });
  assert.deepEqual([s.state(), p.lengths], [1, [38.5]]);
  clock.at += 1000;
  assert.equal(s.time(), 5.25); // between its reports
  s.setMuted(true);
  s.seek(20);
  s.pause();
  assert.deepEqual(take(), [['setVolume', 0], 'mute', ['setCurrentTime', 20], 'pause']);
  say('timeupdate', { seconds: 20, duration: 38.5 });
  say('timeupdate', { seconds: 20.1, duration: 38.5 }); // its last report comes after the pause
  say('getPaused', true);
  assert.deepEqual([s.state(), s.time()], [2, 20.1]);
  s.play();
  say('timeupdate', { seconds: 20.3, duration: 38.5 });
  assert.equal(s.state(), 1);
  say('timeupdate', { seconds: 38.5, duration: 38.5 });
  say('getPaused', true);
  assert.equal(s.state(), 0); // it never says it ended
  s.seek(0);
  s.play();
  say('getPaused', true); // not ended any more
  assert.equal(s.state(), 2);
  s.destroy();
  assert.ok(s.frame.gone && s.cover.gone);
  assert.equal(p.listeners.length, 0);
});

test('one that starts somewhere else is moved once, and one that does not start is clicked', () => {
  const p = player({ start: 30 });
  p.say('ready');
  p.take();
  p.say('timeupdate', { seconds: 0.2, duration: 60 });
  assert.deepEqual(p.take(), [['setCurrentTime', 30]]);
  const ask = p.timers.find(([, ms]) => ms === 1000)[0];
  ask();
  assert.deepEqual(p.take(), ['getPaused']); // its length is known already
  p.timers.find(([, ms]) => ms === 4000)[0]();
  assert.equal(p.clicks.length, 1);
});
