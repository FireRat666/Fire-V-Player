'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const MediaSources = require('../public/media-sources.js');

const out = esbuild.buildSync({
  entryPoints: [path.join(__dirname, '../src/media-sources/am-hook.ts')],
  bundle: true, format: 'cjs', write: false
}).outputFiles[0].text;
const mod = { exports: {} };
vm.runInNewContext(out, { module: mod, exports: mod.exports, URL });
const { parseAmHookSong } = mod.exports;

for (const host of ['music.zhaarey.cn', 'music.1412520.xyz']) {
  test(host + ' identifies a single catalog song for the world screen', () => {
    for (const [route, storefront] of [
      ['https://music.apple.com/us/song/blinding-lights/1499378607?i=123', 'us'],
      ['https:/music.apple.com/au/song/_/1499378607/#details', 'au'],
      ['https://music.apple.com/cn/song/夜曲/1499378607', 'cn'],
      ['https://music.apple.com/us/album/after-hours/1499378108?l=en&i=1499378607', 'us'],
      ['https://music.apple.com/us/album/1499378108/?i=1499378607', 'us']
    ]) {
      const link = 'https://' + host + '/' + route;
      assert.deepEqual({ ...parseAmHookSong(link) }, { host, storefront, id: '1499378607' }, link);
      const media = MediaSources.detect(link);
      assert.equal(media.type, 'amhook');
      assert.equal(media.url, `https://${host}/https://music.apple.com/${storefront}/song/_/1499378607`);
      assert.equal(MediaSources.isTrusted(media), true);
      assert.equal(MediaSources.needsRating(media), false);
    }
  });
}

test('rejects lookalikes, ambiguous selections and non-song pages', () => {
  const root = 'https://music.zhaarey.cn/';
  const song = 'https://music.apple.com/us/song/_/123';
  for (const link of [
    'invalid', song, root, root + 'us/song/_/123', 'https://music.zhaarey.cn.example/' + song,
    'https://music.1412520.xyz@evil.test/' + song, 'https://user@music.1412520.xyz/' + song,
    'https://music.zhaarey.cn:8080/' + song, 'http://music.1412520.xyz/' + song,
    root + 'https://music.apple.com.example/us/song/_/123',
    ...['album/a/123', 'album/123?i=1&i=2', 'album/123?i=-1', 'album/a/b?i=123',
      'song/123', 'song/a/0', 'song/a/123/extra', 'song/a/12x', 'playlist/a/123',
      'artist/a/123', 'music-video/a/123'].map(p => root + 'https://music.apple.com/us/' + p)
  ]) {
    assert.equal(parseAmHookSong(link), null, link);
    assert.equal(MediaSources.isTrusted(MediaSources.detect(link)), false, link);
  }
});

test('restricted worlds allow both song hosts and keep failed pages off', () => {
  const s = require('./browser-scripts.js').load();
  const core = Object.assign(Object.create(s.Core.prototype), { inWorld: () => true, allowMature: false, allowUntrusted: false });
  s.sandbox.window.isBanter = true;
  s.sandbox.BS = { Browser: class {} };
  const { allowedFor } = require('../server/media.js');
  for (const host of ['music.zhaarey.cn', 'music.1412520.xyz']) {
    const root = `https://${host}/https://music.apple.com/us/`;
    const link = root + 'song/_/123';
    assert.equal(allowedFor(core, link), true);
    assert.equal(allowedFor(core, root + 'music-video/_/123'), false);
    assert.equal(core.wantsNativeScreen(link), true);
    core.browserFiles = new Map([[link, 'setup failed']]);
    assert.equal(core.wantsNativeScreen(link), false);
  }
});

test('catalog lookups preserve the host and storefront and ignore preview URLs', async t => {
  const music = require('../server/music.js');
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, 'error');
    return Response.json({ data: [{ type: 'songs', id: '123', attributes: {
      name: 'Song', artistName: 'Artist', durationInMillis: 200046,
      artwork: { url: 'https://is1-ssl.mzstatic.com/image/{w}x{h}bb.jpg' },
      previews: [{ url: 'https://example.org/preview.m4a' }]
    } }] });
  });
  for (const host of ['music.zhaarey.cn', 'music.1412520.xyz']) {
    const base = 'https://' + host;
    const item = await music.resolveLink(base + '/https://music.apple.com/au/album/a/456?i=123');
    assert.equal(requests.at(-1), base + '/amp/v1/catalog/au/songs/123');
    assert.equal(item.link, base + '/https://music.apple.com/au/song/_/123');
    assert.equal(item.title, 'Artist - Song');
    assert.equal(item.duration, 200046);
    assert.equal(item.thumbnail, 'https://is1-ssl.mzstatic.com/image/320x320bb.jpg');
    await assert.rejects(music.streamFor(item.link), /can't be played/);
    assert.deepEqual(await music.resolveLink(item.link), item);
  }
  assert.equal(requests.length, 2);
  await assert.rejects(music.resolveLink('https://music.zhaarey.cn/https://music.apple.com/us/song/_/999'), /storefront/);
});

test('song page starts once, follows volume and seek, and leaves a finished track stopped', () => {
  const code = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '../src/native-video/am-hook.ts')],
    bundle: true, format: 'cjs', write: false
  }).outputFiles[0].text;
  const script = { exports: {} };
  vm.runInNewContext(code, { module: script, exports: script.exports });
  let tick, report, starts = 0, toggles = 0;
  const window = { O: { sendMessage: (_, msg) => { report = JSON.parse(msg); } } };
  const fill = { style: { width: '10%' } };
  const slider = {
    getAttribute: key => key === 'aria-valuemax' ? '200' : '20',
    querySelector: () => fill,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 400, height: 10 }),
    dispatchEvent: e => { if (e.type === 'pointerup') fill.style.width = (e.clientX - 10) / 4 + '%'; }
  };
  let state = 'pause';
  const volume = { value: '1', dispatchEvent() {} };
  const toggle = { getAttribute: () => state, click: () => { toggles++; state = state === 'play' ? 'pause' : 'play'; } };
  const bar = { querySelector: key => ({ '.volume': volume, '.player-toggle': toggle, '.seek': slider })[key] };
  const start = { disabled: true, click: () => starts++ };
  const document = {
    body: { appendChild() {} }, createElement: () => ({ style: {}, addEventListener() {} }),
    querySelector: key => key === '#player' ? bar : start
  };
  vm.runInNewContext(script.exports.AM_HOOK_SCRIPT, {
    window, document, Event, performance, setInterval: fn => { tick = fn; },
    PointerEvent: class { constructor(type, props) { Object.assign(this, props, { type }); } }
  });
  const set = window.__fvpBili.set;
  set({ play: true, volume: 0.25, seekN: 0 });
  assert.equal(starts, 0);
  start.disabled = false;
  tick();
  assert.equal(volume.value, '0.25');
  assert.equal(report.t, 20);
  set({ play: false, volume: 0.25, seekN: 1, seek: 150 });
  tick();
  tick();
  assert.deepEqual([report.t, report.seekN, report.paused, volume.value], [150, 1, true, '0']);
  fill.style.width = '100%';
  set({ play: true, volume: 0.25, seekN: 1 });
  assert.equal(report.ended, true);
  assert.equal(starts, 1);
  assert.equal(toggles, 1);
});
