'use strict';
// BeatSaver songs: the search and links (server/beatsaver.js), and the song taken out of a map's
// .zip by the player page (src/media-players/beatsaver.ts).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const esbuild = require('esbuild');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const MediaSources = require('../public/media-sources.js');

const FILE = path.join(__dirname, '..', 'server', 'beatsaver.js');
const map = (id, songName, upvotes = 1, extra = {}) => ({
  id, name: songName, stats: { upvotes },
  metadata: { songName, songSubName: '', songAuthorName: 'Artist', duration: 200 },
  versions: [{ state: 'Published', downloadURL: `https://r2cdn.beatsaver.com/${id}.zip`, coverURL: `https://eu.cdn.beatsaver.com/${id}.jpg` }],
  ...extra
});

function load(answer) {
  delete require.cache[FILE];
  global.fetch = async url => {
    const body = answer(new URL(url));
    return body ? { ok: true, status: 200, headers: new Headers(), json: async () => body } : { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
  };
  return require(FILE);
}
const realFetch = global.fetch;
test.afterEach(() => { global.fetch = realFetch; });

test('committed server/beatsaver.js matches a fresh build', async () => {
  const fresh = await buildServerTarget(SERVER_TARGETS.find(t => t.name === 'beatsaver'), { write: false });
  assert.equal(fs.readFileSync(FILE, 'utf8'), fresh, 'server/beatsaver.js is out of date; run `npm run build`');
});

test('BeatSaver links are told apart, trusted and rated', () => {
  assert.deepEqual({ ...MediaSources.detect('https://beatsaver.com/maps/3B1FF') }, { type: 'beatsaver', id: '3b1ff', stream: true });
  assert.equal(MediaSources.detect('https://beatsaver.com/profile/58338'), null);
  assert.equal(MediaSources.detect('https://beatsaver.com/maps/nothex!'), null);
});

test('a search gives each song once, by its best map, over both pages', async () => {
  const bs = load(url => (url.pathname.endsWith('/0')
    ? { docs: [map('a1', 'Song', 5), map('a2', 'song', 50), map('a3', 'Other'), null, map('a4', 'Bad', 1, { versions: [] })] }
    : { docs: [map('b1', 'Third')] }));
  const got = await bs.search('song');
  assert.deepEqual(got.map(v => v.link), ['https://beatsaver.com/maps/a2', 'https://beatsaver.com/maps/a3', 'https://beatsaver.com/maps/b1']);
  assert.equal(got[0].title.toLowerCase(), 'artist - song');
  assert.equal(got[0].duration, 200000);
});

test('the second page failing leaves the first, and the first failing is an error', async () => {
  const first = load(url => (url.pathname.endsWith('/0') ? { docs: [map('a1', 'Song')] } : null));
  assert.equal((await first.search('song')).length, 1);
  await assert.rejects(load(() => null).search('song'));
});

test('a link gives the song and its .zip, only from BeatSaver\'s own servers', async () => {
  const bs = load(url => (url.pathname.endsWith('/a1') ? map('a1', 'Song') : url.pathname.endsWith('/a2')
    ? map('a2', 'Song', 1, { versions: [{ state: 'Published', downloadURL: 'https://evil.test/x.zip' }] }) : null));
  assert.equal((await bs.resolveLink('https://beatsaver.com/maps/a1')).title, 'Artist - Song');
  assert.deepEqual({ ...await bs.streamFor('https://beatsaver.com/maps/a1') },
    { url: 'https://r2cdn.beatsaver.com/a1.zip', live: false, audio: true, type: 'beatsaver' });
  await assert.rejects(async () => bs.streamFor('https://beatsaver.com/maps/a2'));
  await assert.rejects(async () => bs.streamFor('https://beatsaver.com/maps/a3'));
});

// ---- the song in the .zip

function zip(files) {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [name, data, stored] of files) {
    const n = Buffer.from(name);
    const body = stored ? data : zlib.deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(stored ? 0 : 8, 8); local.writeUInt16LE(n.length, 26); local.writeUInt16LE(4, 28);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(stored ? 0 : 8, 10); entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    list.push(entry, n);
    parts.push(local, n, Buffer.alloc(4), body); // an extra field only the local header has
    at += 30 + n.length + 4 + body.length;
  }
  const dir = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, dir, end, Buffer.from('a comment')]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

function loadClient(buffer) {
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'src', 'media-players', 'beatsaver.ts')], bundle: true, format: 'cjs', write: false
  });
  const module = { exports: {} };
  vm.runInThisContext(`(function (module, exports, fetch) {${outputFiles[0].text}\n})`)(module, module.exports, async () => new Response(buffer));
  return module.exports;
}
const song = Buffer.from('OggS the song '.repeat(50));
const other = Buffer.from('OggS preview '.repeat(90));

test('the song Info.dat names is taken out of the .zip, stored or packed, in both map versions', async () => {
  for (const [info, stored] of [[{ _songFilename: 'Song.egg' }, false], [{ version: '4.0.0', audio: { songFilename: 'song.egg' } }, true]]) {
    const { beatSaverSong } = loadClient(zip([
      ['other.ogg', other], ['Info.dat', Buffer.from(`\uFEFF${JSON.stringify(info)}`)], ['song.egg', song, stored]
    ]));
    const blob = await beatSaverSong('x');
    assert.equal(blob.type, 'audio/ogg');
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), song);
  }
});

test('with no Info.dat the largest song is used; no song, or no .zip, is an error', async () => {
  const blob = await loadClient(zip([['a.ogg', song, true], ['b.ogg', other, true]])).beatSaverSong('x');
  assert.equal(blob.size, other.length);
  await assert.rejects(loadClient(zip([['a.txt', song]])).beatSaverSong('x'), /No song/);
  await assert.rejects(loadClient(new ArrayBuffer(100)).beatSaverSong('x'), /Not a \.zip/);
});
