'use strict';
// PeerTube (server/peertube.js): links on any of its sites, its search, and where a video plays
// from, with made-up answers in PeerTube's own forms.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');

const file = name => path.join(__dirname, '..', 'server', `${name}.js`);
const ID = 'pAQiVCgv2CsLg79KKXUoMw';
const UUID = 'bf1f3fb5-b119-4f9f-9930-8e20e892b898';
const LINK = `https://video.example.org/w/${ID}`;
const realFetch = global.fetch;
const lists = require(file('lists'));
const realPublic = lists.fetchPublic;
test.afterEach(() => { global.fetch = realFetch; lists.fetchPublic = realPublic; });

const json = body => ({ ok: true, status: 200, json: async () => body });
const video = (extra = {}) => ({
  uuid: UUID, shortUUID: ID, name: 'Big Buck Bunny', duration: 596, isLive: false, nsfw: false, thumbnailPath: '/lazy-static/thumbnails/a.jpg',
  state: { id: 1 }, channel: { displayName: 'Blender', host: 'video.example.org' }, files: [], streamingPlaylists: [], ...extra
});
/** The module afresh: `sites` in the directory, `answer(url)` what a site's own API gives (a number: that status). */
function fresh({ sites = ['video.example.org'], answer = () => video(), found = [] } = {}) {
  const asked = [];
  global.fetch = async url => {
    asked.push(String(url));
    if (/instances\.joinpeertube\.org/.test(url)) {
      if (!sites) return { ok: false, status: 502 };
      const start = Number(new URL(url).searchParams.get('start'));
      return json({ total: sites.length, data: sites.slice(start, start + 1000).map(host => ({ host })) });
    }
    return json({ data: found });
  };
  lists.fetchPublic = async (url, opts) => {
    asked.push(String(url));
    assert.equal(opts.httpsOnly, true);
    const a = answer(url);
    return typeof a === 'number' ? { ok: false, status: a } : json(a);
  };
  delete require.cache[file('peertube')];
  return { peertube: require(file('peertube')), asked };
}

test('a video is told by its page, on any site, and nothing else is', () => {
  for (const [link, id] of [
    [LINK, ID], [`${LINK}?start=1m`, ID], [`https://video.example.org/videos/watch/${UUID}`, UUID],
    [`https://tube.test.co/videos/embed/${ID}`, ID], [`https://tube.test.co/videos/watch/${ID}/`, ID]
  ]) {
    const m = MediaSources.detect(link);
    assert.deepEqual([m && m.type, m && m.id, m && m.stream], ['peertube', id, true], link);
    assert.equal(MediaSources.isTrusted(m), true);
    assert.equal(MediaSources.needsRating(m), true);
  }
  for (const link of [
    `http://video.example.org/w/${ID}`, `https://video.example.org:8443/w/${ID}`, `https://localhost/w/${ID}`, 'https://video.example.org/w/short',
    `https://video.example.org/w/p/${ID}`, 'https://video.example.org/videos/trending', `https://www.youtube.com/w/${ID}`
  ]) {
    const m = MediaSources.detect(link);
    assert.ok(!m || m.type !== 'peertube', link);
  }
});

test('search gives videos that play, each by its own site\'s page, and none marked as sensitive', async () => {
  const { peertube, asked } = fresh({ found: [video(), video({ nsfw: true, shortUUID: ID.replace('p', 'q') }), video({ isLive: true, duration: 0, channel: { displayName: '', host: 'Live.Example.org' } }), video({ channel: null }), video({ shortUUID: 'x', uuid: null })] });
  const found = await peertube.search('Bunny');
  assert.deepEqual(found.map(v => [v.title, v.link, v.duration, v.channel.name]), [
    ['Big Buck Bunny', LINK, 596000, 'Blender, video.example.org'],
    ['Big Buck Bunny', `https://live.example.org/w/${ID}`, 0, 'live.example.org']
  ]);
  assert.equal(found[0].thumbnail, 'https://video.example.org/lazy-static/thumbnails/a.jpg');
  assert.match(asked[0], /nsfw=false/);
  // Adding one doesn't ask its site again whether it's for adults.
  assert.equal(await peertube.isMature(LINK), false);
  await peertube.search('bunny');
  assert.equal(asked.length, 1);
});

test('a link is looked up on its own site, and becomes its short link', async () => {
  const { peertube } = fresh();
  const found = await peertube.resolveLink(`https://video.example.org/videos/watch/${UUID}`);
  assert.deepEqual(found, { title: 'Big Buck Bunny', thumbnail: 'https://video.example.org/lazy-static/thumbnails/a.jpg', duration: 596000, link: LINK, mature: false });
  const gone = fresh({ answer: () => 404 });
  await assert.rejects(gone.peertube.resolveLink(LINK), /isn't on video\.example\.org, or isn't public/);
});

test('only sites in PeerTube\'s directory are asked', async () => {
  const { peertube, asked } = fresh({ sites: Array.from({ length: 1200 }, (_, k) => `site${k}.example.org`) });
  await assert.rejects(peertube.streamFor(LINK), /isn't in PeerTube's directory/);
  await assert.rejects(peertube.isMature(LINK), /isn't in PeerTube's directory/);
  assert.ok(!asked.some(u => u.includes('video.example.org')), 'the site itself is never asked');
  assert.match((await peertube.resolveLink(`https://site1100.example.org/w/${ID}`)).link, /site1100/); // on the second page
  await assert.rejects(fresh({ sites: null }).peertube.streamFor(LINK), /Couldn't check that link with PeerTube's directory/);
});

test('a video plays from its stream, or its best .mp4 up to 1080p, and says whether it is for adults', async () => {
  const mp4 = id => ({ fileUrl: `https://cdn.example.org/${id}.mp4`, resolution: { id } });
  const plays = async extra => fresh({ answer: () => video(extra) }).peertube.streamFor(LINK);
  const hls = [{ playlistUrl: 'https://cdn.example.org/master.m3u8' }];
  assert.deepEqual(await plays({ streamingPlaylists: hls, files: [mp4(720)], nsfw: true }), { url: 'https://cdn.example.org/master.m3u8', mature: true });
  assert.deepEqual(await plays({ files: [mp4(360), mp4(2160), mp4(1080), mp4(720)] }), { url: 'https://cdn.example.org/1080.mp4', type: 'file', mature: false });
  assert.equal((await plays({ files: [mp4(2160), mp4(1440)] })).url, 'https://cdn.example.org/1440.mp4');
  assert.deepEqual(await plays({ isLive: true, streamingPlaylists: hls }), { url: 'https://cdn.example.org/master.m3u8', live: true, mature: false });
  await assert.rejects(plays({ isLive: true, state: { id: 4 }, streamingPlaylists: hls }), /hasn't started/);
  await assert.rejects(plays({ isLive: true, state: { id: 5 }, streamingPlaylists: hls }), /is over/);
  await assert.rejects(plays({ files: [{ fileUrl: 'http://cdn.example.org/a.mp4' }] }), /can't be played here/);
});

test('the screen plays an .mp4 as a file, and refuses one for adults where the world does', async () => {
  const code = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/media-players/video-element-stream.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text;
  const play = async (body, allowMature = false) => {
    const mod = { exports: {} };
    vm.runInNewContext(code, { module: mod, exports: mod.exports, console, MediaSources, window: {}, AbortController, setTimeout, clearTimeout, encodeURIComponent, fetch: async () => json(body) });
    const did = [];
    mod.exports.loadServerStream({ matureAllowed: () => allowMature, refuseMature: () => did.push('refused'), load: (o, m) => did.push(m.type) }, { link: LINK, onError: m => did.push(m) }, {});
    await new Promise(r => setTimeout(r, 5));
    return did.join();
  };
  assert.equal(await play({ url: 'https://x.test/a.mp4', type: 'file', mature: false }), 'file');
  assert.equal(await play({ url: 'https://x.test/a.m3u8', mature: false }), 'hls');
  assert.equal(await play({ url: 'https://x.test/a.m3u8', mature: true }), 'refused');
  assert.equal(await play({ url: 'https://x.test/a.m3u8', mature: true }, true), 'hls');
});
