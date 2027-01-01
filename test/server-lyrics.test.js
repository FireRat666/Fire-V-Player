'use strict';
// LRCLIB lyrics lookups (server/lyrics.js). Who can change a room's lyrics is in server-app.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');

const FILE = path.join(__dirname, '..', 'server', 'lyrics.js');
const record = (id, trackName, artistName, duration, extra = {}) =>
  ({ id, trackName, artistName, duration, instrumental: false, syncedLyrics: '[00:01.00] one\n[00:03.50] two\n[00:05.00]', ...extra });

function load(answer) {
  delete require.cache[FILE];
  const asked = [];
  global.fetch = async (url, opts) => {
    asked.push({ q: new URL(url).searchParams.get('q'), headers: opts.headers });
    const a = answer(new URL(url).searchParams.get('q'));
    return Array.isArray(a) ? { ok: true, status: 200, headers: new Headers(), json: async () => a } : a;
  };
  return { lyrics: require(FILE), asked };
}
const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; });

test('committed server/lyrics.js matches a fresh build', async () => {
  const fresh = await buildServerTarget(SERVER_TARGETS.find(t => t.name === 'lyrics'), { write: false });
  assert.equal(fs.readFileSync(FILE, 'utf8'), fresh, 'server/lyrics.js is out of date; run `npm run build`');
});

test('a video title is cut down to the song', () => {
  const { cleanTitle } = require(FILE);
  for (const [title, song] of [
    ['Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley - Never Gonna Give You Up'],
    ['Queen - Bohemian Rhapsody | Karaoke Version | KaraFun', 'Queen - Bohemian Rhapsody'],
    ['Song [Lyrics] ft. Someone', 'Song Someone'],
    ['Artist - Song (Remix)', 'Artist - Song Remix'],
    ['Queen - Bohemian Rhapsody Official Music Video HD', 'Queen - Bohemian Rhapsody'],
    ['Queen - Bohemian Rhapsody - Karaoke Version', 'Queen - Bohemian Rhapsody'],
    // Words that can say what kind of video it is, but are the song's own here.
    ['Lana Del Rey - Video Games (Official Video)', 'Lana Del Rey - Video Games'],
    ['U2 - With Or Without You', 'U2 - With Or Without You'],
    ['The Buggles - Video Killed The Radio Star', 'The Buggles - Video Killed The Radio Star'],
    ['Drake - Karaoke', 'Drake - Karaoke']
  ]) assert.equal(cleanTitle(title), song);
});

test('a word kept in the title that hides the song is left out of a second search', async () => {
  const { lyrics, asked } = load(url => (/karaoke/i.test(url) ? [] : [record(1, 'Hello', 'Adele', 200)]));
  const got = await lyrics.find('Karaoke Adele - Hello', 200000);
  assert.equal(got.found, true);
  assert.equal(got.track, 'Hello');
  assert.equal(asked.length, 2);
});

test('LRC and Lyricsfile lines and words are read', () => {
  const { parseLrc, parseLyricsfile } = require(FILE);
  assert.deepEqual(parseLrc('[ar: A]\n[00:01.50] one\n[00:03.00]\n[00:10.00][00:20.00] again'),
    [[1500, 3000, 'one'], [10000, 20000, 'again'], [20000, 28000, 'again']]);
  const file = "version: '1.0'\nlines:\n- text: 'We''re here'\n  start_ms: 1000\n  end_ms: 2000\n  words:\n  - text: 'We''re '\n    start_ms: 1000\n  - text: here\n    start_ms: 1500\n- text: Next\n  start_ms: 3000\n";
  assert.deepEqual(parseLyricsfile(file), [[1000, 2000, "We're here", [[1000, "We're "], [1500, 'here']]], [3000, 11000, 'Next']]);
  assert.deepEqual(parseLyricsfile('lines:\n- text: |\n    folded\n'), []); // a form it doesn't read: LRC is used
  assert.deepEqual(parseLyricsfile('nothing'), []);
});

test('the best match is the right song at the right length, and only ones with times', async () => {
  const { lyrics, asked } = load(() => [
    record(1, 'Other Tune', 'Queen', 200),
    record(2, 'Song', 'Someone Else', 200),
    record(3, 'Song', 'Queen', 260),
    record(4, 'Song', 'Queen', 201),
    record(5, 'Song', 'Queen', 200, { syncedLyrics: null, plainLyrics: 'words' }),
    record(6, 'Song', 'Queen', 200, { instrumental: true })
  ]);
  const found = await lyrics.find('Queen - Song (Official Video)', 200000);
  assert.deepEqual([found.found, found.id, found.index, found.count], [true, 4, 0, 3]);
  assert.deepEqual(found.lines, [[1000, 3500, 'one'], [3500, 5000, 'two']]);
  assert.equal((await lyrics.find('Queen - Song (Official Video)', 200000, 3)).id, 3);
  assert.equal(asked.length, 1); // kept
  // LRCLIB asks apps to say which they are.
  assert.equal(asked[0].headers['user-agent'], 'Fire-V-Player (https://github.com/FireRat666/Fire-V-Player)');
});

test('a song LRCLIB has only by its name is found, and one it has not says so', async () => {
  const { lyrics, asked } = load(q => (q === 'Song Name' ? [record(9, 'Song Name', 'Real Artist', 100)] : []));
  assert.equal((await lyrics.find('Uploader - Song Name', 100000)).id, 9);
  assert.deepEqual(asked.map(a => a.q), ['Uploader - Song Name', 'Song Name']);
  assert.deepEqual(await lyrics.find('Nothing Here', 0), { found: false });
  assert.deepEqual(await lyrics.find('', 0), { found: false });
});

test('told to wait, it stops asking, and a failure is not kept', async () => {
  const { lyrics, asked } = load(() => ({ ok: false, status: 429, headers: new Headers({ 'retry-after': '30' }) }));
  await assert.rejects(lyrics.find('Some Song', 0), /429/);
  await assert.rejects(lyrics.find('Some Song', 0), /busy/);
  assert.equal(asked.length, 1);
});

test('the list to pick from has lrcmux\'s too, and not one song over and over', async () => {
  const many = [1, 2, 3, 4, 5, 6].map(id => record(id, 'Song', 'Queen', 200)).concat(record(7, 'Song', 'Cover Band', 200));
  const { lyrics } = load(() => many);
  const lrclib = global.fetch;
  let mux = 0;
  global.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://api.lrcmux.dev/')) return lrclib(url, opts);
    mux++;
    return { ok: true, status: 200, headers: new Headers(), json: async () => ({ track: { title: 'Song', artist: 'Queen', duration: 200 }, lines: [{ text: 'other words', start: 0, end: 900 }] }) };
  };
  assert.deepEqual((await lyrics.options('Queen - Song', 200000)).map(m => m.id), [1, 2, 3, 4, 7, -1]);
  assert.equal((await lyrics.find('Queen - Song', 200000)).id, 1);
  const picked = await lyrics.find('Queen - Song', 200000, -1);
  assert.deepEqual([picked.id, picked.from, picked.lines[0][2]], [-1, 'lrcmux', 'other words']);
  assert.equal(mux, 1); // kept
});

test('picked lyrics are found by their number when they are not among the matches any more', async () => {
  const { lyrics } = load(() => [record(1, 'Song', 'Queen', 200)]);
  const search = global.fetch;
  const urls = [];
  global.fetch = async (url, opts) => {
    if (!String(url).includes('/api/get/')) return search(url, opts);
    urls.push(String(url));
    return /77$/.test(url) ? { ok: true, status: 200, headers: new Headers(), json: async () => record(77, 'Song', 'Queen', 150) } : { ok: false, status: 404, headers: new Headers() };
  };
  const both = await Promise.all([lyrics.find('Queen - Song', 200000, 77), lyrics.find('Queen - Song', 200000, 77)]);
  assert.deepEqual(both.map(f => f.id), [77, 77]);
  assert.deepEqual(urls, ['https://lrclib.net/api/get/77']); // once for everyone
  assert.equal((await lyrics.find('Queen - Song', 200000, 78)).id, 1); // gone: the best match
});
