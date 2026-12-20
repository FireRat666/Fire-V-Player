'use strict';
// The player page's captions: a choice is put on the player and reported as shown, whatever
// YouTube's embedded player answers (it goes on naming the track from before).
const test = require('node:test');
const assert = require('node:assert');
const { loadPlayer } = require('./browser-scripts.js');

const VIDEO = 'dQw4w9WgXcQ';
const track = (languageCode, kind = '') => ({ languageCode, kind, vss_id: `${kind === 'asr' ? 'a' : ''}.${languageCode}` });

// A page whose YouTube player always says `stale` shows; next() is its next report to the world.
function page(list, stale, setOption = () => {}) {
  const { Player, Commands } = loadPlayer();
  const written = [];
  let got;
  const p = Object.create(Player.prototype);
  p.core = { captions: true };
  p.player = {
    getVideoData: () => ({ video_id: VIDEO }),
    getOption: (module, name) => (name === 'tracklist' ? list : name === 'track' ? stale : []),
    setOption(module, name, t) { written.push(t); setOption(); }
  };
  const next = () => new Promise(resolve => { got = resolve; });
  p.sendBrowserMessage = m => { if (m.path === Commands.CAPTION_TRACKS) got(m.data); };
  const choose = id => p.parseMessage(JSON.stringify({ path: Commands.CAPTION_TRACK, data: { videoId: VIDEO, id } }));
  return { p, written, next, choose };
}

test('a chosen caption track is reported as shown though YouTube still names the last one', async () => {
  const { written, next, choose } = page([track('en'), track('de')], track('en'));
  const report = next();
  choose('.de');
  assert.equal((await report).current, '.de');
  assert.equal(written[0].languageCode, 'de');
});

test('a choice YouTube already names is still put on', async () => {
  const { written, next, choose } = page([track('en'), track('ja')], track('ja'));
  const report = next();
  choose('.ja');
  assert.equal((await report).current, '.ja');
  assert.equal(written.length, 1);
});

test('captions that could not be put on: what YouTube says shows is reported', async () => {
  const { next, choose } = page([track('en'), track('de')], track('en'), () => { throw new Error('no'); });
  const report = next();
  choose('.de');
  assert.equal((await report).current, '.en');
});

test('automatic English written by its language alone is reported by its own id', async () => {
  const { p, next } = page([track('en', 'asr')], null);
  const report = next();
  p.pickCaptionTrack(0);
  assert.equal((await report).current, 'a.en');
});

test('captions turned off before a choice\'s check: the choice isn\'t reported as shown', async () => {
  const { p, choose } = page([track('en'), track('de')], track('en'));
  const reports = [];
  p.sendBrowserMessage = m => reports.push(m.data);
  choose('.de');
  p.core.captions = false;
  await new Promise(r => setTimeout(r, 700));
  assert.ok(!reports.some(r => r && r.current === '.de'));
});
