'use strict';
// Owncast (server/owncast.js): its directory's live streams, how a stream's plain address is told
// from any other, and where one plays from, with made-up answers in Owncast's own forms.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');

const ROOT = path.join(__dirname, '..');
const file = name => path.join(ROOT, 'server', `${name}.js`);
const LINK = 'https://live.example.org/#owncast';
const realFetch = global.fetch;
const realNow = Date.now;
const lists = require(file('lists'));
const realPublic = lists.fetchPublic;
test.afterEach(() => { global.fetch = realFetch; lists.fetchPublic = realPublic; Date.now = realNow; });

const json = body => ({ ok: true, status: 200, json: async () => body });
const stream = (url, extra = {}) => ({ name: 'Retro TV', description: 'Old films', streamTitle: 'Space Movies', url, tags: [{ name: 'sci fi' }], nsfw: false, ...extra });
const LIVE = [
  stream('https://live.example.org'),
  stream('https://adult.example.org/', { name: 'Late TV', streamTitle: '', nsfw: true }),
  stream('http://plain.example.org'), stream('https://port.example.org:8443'), stream('https://path.example.org/tv/'), stream('not an address'), null
];
const REST = [stream('https://Off.Example.org', { name: 'Off TV', streamTitle: 'Off TV' })];
/** The module afresh: what its directory has (null: it's down), and whether each site is on (a number: that status). */
function fresh({ live = LIVE, rest = REST, online = true } = {}) {
  const asked = [];
  const state = { live };
  global.fetch = async url => {
    asked.push(String(url));
    return state.live ? json({ sections: [{ name: "What's Streaming Now", instances: state.live }, { name: 'More Owncast Instances', instances: rest }] }) : { ok: false, status: 502 };
  };
  lists.fetchPublic = async (url, opts) => {
    asked.push(String(url));
    assert.equal(opts.httpsOnly, true);
    return typeof online === 'number' ? { ok: false, status: online } : json({ online });
  };
  delete require.cache[file('owncast')];
  return { owncast: require(file('owncast')), asked, state };
}

test('only an address marked as Owncast\'s is a stream', () => {
  const m = MediaSources.detect(LINK);
  assert.deepEqual([m.type, m.site, m.live, m.stream], ['owncast', 'live.example.org', true, true]);
  assert.equal(MediaSources.isTrusted(m), true);
  assert.equal(MediaSources.needsRating(m), true);
  for (const link of [
    'https://live.example.org/', 'http://live.example.org/#owncast', 'https://live.example.org:8443/#owncast', 'https://localhost/#owncast',
    'https://live.example.org/a/#owncast', 'https://live.example.org/?a=1#owncast', 'https://live.example.org/a.mp4#owncast'
  ]) assert.equal(MediaSources.detect(link), null, link);
  // Its stream's own address is still a stream from any site, for worlds that allow those.
  assert.equal(MediaSources.detect('https://live.example.org/hls/stream.m3u8').type, 'hls');
});

test('search finds the live streams with every word, and marks the ones for adults', async () => {
  const { owncast, asked } = fresh();
  const found = await owncast.search('space SCI films');
  assert.deepEqual(found, [{
    title: 'Retro TV: Space Movies', thumbnail: 'https://live.example.org/thumbnail.jpg', duration: 0, link: LINK,
    channel: { name: 'Owncast, live.example.org', link: LINK }, source: 'owncast', mature: false
  }]);
  assert.deepEqual((await owncast.search('Owncast')).map(s => [s.title, s.mature]), [['Retro TV: Space Movies', false], ['Late TV', true]]);
  assert.deepEqual(await owncast.search('off'), []); // in the directory, but not on
  assert.equal(asked.length, 1);
});

test('a pasted address is found in the directory, and any other is left alone', async () => {
  const { owncast, asked } = fresh();
  assert.equal((await owncast.find('https://live.example.org')).link, LINK);
  assert.equal((await owncast.find('https://live.example.org/embed/video')).link, LINK);
  assert.equal((await owncast.find('https://off.example.org/')).title, 'Off TV'); // can be added before it's on
  assert.equal((await owncast.find('https://adult.example.org/')).mature, true);
  for (const link of ['https://other.example.org/', 'https://live.example.org/about', 'http://live.example.org/', 'nothing']) assert.equal(await owncast.find(link), null, link);
  assert.equal(asked.length, 1);
  assert.equal(await fresh({ live: null }).owncast.find('https://live.example.org'), null);
});

test('only sites in the directory are asked, and a stream that is off says so', async () => {
  const { owncast, asked } = fresh();
  assert.deepEqual(await owncast.streamFor(LINK), { url: 'https://live.example.org/hls/stream.m3u8', live: true, mature: false });
  assert.equal((await owncast.streamFor('https://adult.example.org/#owncast')).mature, true);
  await assert.rejects(owncast.streamFor('https://other.example.org/#owncast'), /isn't in Owncast's directory/);
  await assert.rejects(owncast.isMature('https://other.example.org/#owncast'), /isn't in Owncast's directory/);
  assert.ok(!asked.some(u => u.includes('other.example.org')), 'the site itself is never asked');
  await assert.rejects(fresh({ online: false }).owncast.streamFor(LINK), /Retro TV isn't live right now/);
  await assert.rejects(fresh({ online: 502 }).owncast.streamFor(LINK), /Couldn't reach live\.example\.org/);
  await assert.rejects(fresh({ live: null }).owncast.streamFor(LINK), /Couldn't reach Owncast's directory/);
});

test('the directory is asked again after two minutes, and its last list does while it is down', async () => {
  const { owncast, asked, state } = fresh();
  await owncast.search('live');
  state.live = null;
  Date.now = () => realNow() + 3 * 60 * 1000;
  assert.equal((await owncast.search('live')).length, 2);
  assert.equal(await owncast.isMature(LINK), false);
  assert.equal(asked.length, 2); // not again at once
  state.live = [];
  Date.now = () => realNow() + 4 * 60 * 1000;
  assert.deepEqual(await owncast.search('live'), []);
});

test('a pasted stream is added by its marked link, and one for adults only where the world allows it', async () => {
  fresh();
  delete require.cache[file('media')];
  const media = require(file('media'));
  const found = await media.sniffRadio('https://live.example.org/');
  assert.equal(found.link, LINK);
  assert.equal(media.allowedFor({}, found.link), true);
  assert.equal((await media.screenMature({}, found)).mature, undefined);
  const adult = await media.sniffRadio('https://adult.example.org/');
  await assert.rejects(media.screenMature({}, adult), /for adults/);
  assert.equal((await media.screenMature({ allowMature: true }, adult)).link, 'https://adult.example.org/#owncast');
  delete require.cache[file('media')];
});

test("Browse marks an Owncast site's address, and keeps the directory's links in its window", () => {
  const module = { exports: {} };
  vm.runInNewContext(esbuild.buildSync({ entryPoints: [path.join(ROOT, 'src/site-browser/page-script.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text, { module, exports: module.exports });
  const run = (url, extra = {}) => {
    const sent = [], timers = [], clicks = [];
    const u = new URL(url);
    const location = { href: u.href, hostname: u.hostname, pathname: u.pathname, origin: u.origin };
    const sandbox = {
      console, location, Date, JSON, setInterval() {}, clearTimeout() {}, setTimeout: fn => timers.push(fn), HTMLMediaElement: function () {},
      document: { title: 'Retro TV', addEventListener: (type, fn) => { if (type === 'click') clicks.push(fn); }, querySelectorAll: () => [], documentElement: {} },
      addEventListener() {}, O: { sendMessage: (_, m) => sent.push(JSON.parse(m)) }, ...extra
    };
    sandbox.window = sandbox;
    vm.runInNewContext(module.exports.PAGE_SCRIPT, sandbox);
    timers.forEach(fn => fn());
    return { page: sent.find(m => m.type === 'page').url, clicks, location };
  };
  const own = { configHydration: '{"version":"Owncast v0.2.3-linux-64bit (x)"}' };
  assert.equal(run('https://live.example.org/', own).page, LINK);
  assert.equal(run('https://live.example.org/admin', own).page, 'https://live.example.org/admin');
  assert.equal(run('https://live.example.org/').page, 'https://live.example.org/');
  const dir = run('https://owncast.directory/');
  let stopped = 0;
  const e = { preventDefault: () => stopped++, stopPropagation() {}, target: { closest: s => (s === 'a[target="_blank"]' ? { href: 'https://live.example.org/' } : null) } };
  dir.clicks.at(-1)(e);
  assert.deepEqual([dir.location.href, stopped], ['https://live.example.org/', 1]);
});
