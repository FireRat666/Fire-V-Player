'use strict';
// "Someone can't play this. Replace it?": never with the video itself, and not once it's gone.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
function load(entry, mocks = {}) {
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [path.join(ROOT, entry)], bundle: true, write: false, format: 'cjs', platform: 'node',
    external: mocks.deps ? ['*/deps.js', '*/app-class.js'] : []
  });
  const module = { exports: {} };
  vm.runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => mocks.deps, console: { log() {} } });
  return module.exports;
}
const link = id => `https://www.youtube.com/watch?v=${id}`;

test('the alternative is another video, whatever form its link has', async () => {
  let videos;
  const { handleVideoUnavailable } = load('src/server/app/videos.ts', { deps: { searchVideos: async () => ({ videos }), Commands: { SHOW_REPLACE_PROMPT: 'ask' } } });
  const sent = [];
  const host = { i: 'r', u: { id: 'h', name: 'Host' } };
  const app = {
    videoPlayers: { r: { playlist: [{ link: link('blocked0001'), title: 'Song' }], sockets: [host], host: host.u } },
    getYoutubeId: l => (/(?:v=|be\/)([\w-]{11})/.exec(l) || [])[1],
    send: (ws, name, data) => sent.push(data.alternative.link)
  };
  const fail = () => handleVideoUnavailable(app, { link: link('blocked0001') }, host);
  videos = [{ link: 'https://youtu.be/blocked0001' }];
  await fail();
  assert.deepEqual(sent, [], 'only itself was found');
  videos.push({ link: link('another0001') });
  await fail();
  assert.deepEqual(sent, [link('another0001')]);
});

test('the question goes when its video leaves the playlist', () => {
  const { dropGoneReplacement } = load('src/playlist-panel/actions-playback.ts');
  const panel = { pendingReplacement: { original: { link: 'a' }, alternative: { link: 'b' } } };
  dropGoneReplacement(panel, [{ link: 'a' }]);
  assert.ok(panel.pendingReplacement);
  dropGoneReplacement(panel, [{ link: 'c' }]);
  assert.equal(panel.pendingReplacement, null);
});
