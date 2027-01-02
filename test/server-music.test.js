'use strict';
// Songs from music sites (server/music.js), the Internet Archive's music (server/archive.js) and
// lrcmux's lyrics (server/lyrics.js), with made-up answers in the sites' own forms.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const file = name => path.join(__dirname, '..', 'server', `${name}.js`);
function fresh(name) {
  delete require.cache[file(name)];
  return require(file(name));
}
const realFetch = global.fetch;
test.afterEach(() => {
  global.fetch = realFetch;
});

/** Answers fetch with `answer(url)`: an object, or a number for a failing status. */
function fakeFetch(answer) {
  const asked = [];
  global.fetch = async (url, opts) => {
    asked.push({ url: new URL(url), headers: opts.headers });
    const a = answer(new URL(url));
    return typeof a === 'number' ? { ok: false, status: a, headers: new Headers(a === 429 ? { 'retry-after': '60' } : {}) }
      : { ok: true, status: 200, headers: new Headers(), json: async () => a };
  };
  return asked;
}

test('Audius: search leaves out what cannot play, and a song streams from Audius itself', async () => {
  const music = fresh('music');
  const track = (id, extra = {}) => ({ id, title: 'Song', duration: 200, permalink: `/dj/song-${id}`, is_streamable: true, user: { name: 'DJ' }, artwork: { '480x480': 'https://x.test/a.jpg' }, ...extra });
  const asked = fakeFetch(u => ({ data: u.pathname.endsWith('/resolve') ? track('a1') : [track('a1'), track('b', { is_stream_gated: true }), track('c', { is_streamable: false }), track('d', { is_delete: true }), track('e', { title: 'Other - Tune' })] }));
  const found = await music.search('audius', 'Song');
  assert.deepEqual(found.map(v => v.title), ['DJ - Song', 'Other - Tune']);
  assert.deepEqual([found[0].link, found[0].duration, found[0].source], ['https://audius.co/dj/song-a1', 200000, 'audius']);
  await music.search('audius', 'song');
  assert.equal(asked.length, 1); // kept
  assert.equal(asked[0].headers['user-agent'], 'karaoke-player/1.0'); // which player this is isn't told
  assert.deepEqual(await music.streamFor(found[0].link), { url: 'https://api.audius.co/v1/tracks/a1/stream?app_name=karaoke-player', live: false, audio: true });
});

test('Hayasaka: search finds JioSaavn songs, and a song streams from JioSaavn\'s CDN', async () => {
  const music = fresh('music');
  const song = (id, extra = {}) => ({
    id, name: 'Demons', url: `https://www.jiosaavn.com/song/demons/${id}`, duration: '231',
    primaryArtists: 'Imagine Dragons', artists: { primary: [{ name: 'Imagine Dragons' }] },
    image: [{ url: 'https://x.test/a.jpg' }, { url: 'https://x.test/b.jpg' }],
    downloadUrl: [
      { quality: '96kbps', url: 'https://aac.saavncdn.com/x_96.mp4' },
      { quality: '320kbps', url: 'https://aac.saavncdn.com/x_320.mp4' }
    ],
    ...extra
  });
  const asked = fakeFetch(u => (u.pathname.endsWith('/search')
    ? { data: { songs: { results: [song('Qw9edk1hY0Y'), song('a', { url: 'https://www.jiosaavn.com/album/x/a' }), song('b', { url: 'https://jiosaavn.com.evil.test/song/a/b' })] } } }
      : { data: [song('Qw9edk1hY0Y')] }));
  const found = await music.search('hayasaka', 'Demons');
  assert.deepEqual(found.map(v => v.title), ['Imagine Dragons - Demons']);
  assert.deepEqual([found[0].link, found[0].duration, found[0].source], ['https://www.jiosaavn.com/song/demons/Qw9edk1hY0Y', 231000, 'hayasaka']);
  assert.match(String(found[0].thumbnail), /b\.jpg$/); // the biggest cover, not the first
  await music.search('hayasaka', 'demons');
  assert.equal(asked.length, 1); // kept, as the others are
  const resolved = await music.resolveLink('https://www.jiosaavn.com/song/demons/Qw9edk1hY0Y');
  assert.equal(resolved.channel.name, 'Imagine Dragons');
  assert.deepEqual(await music.streamFor(resolved.link), { url: 'https://aac.saavncdn.com/x_320.mp4', live: false, audio: true });
  fakeFetch(() => ({ data: [] }));
  await assert.rejects(music.streamFor('https://www.jiosaavn.com/song/gone/Qw9edk1hY0Y'), /isn't there/);
});

test('Monochrome searches its catalog and streams from its own CDN', async () => {
  const music = fresh('music');
  const id = '154150918357520384';
  const track = { trackId: id, id, title: 'Demons', artistNames: ['Imagine Dragons'], artwork: 'https://x.test/a.jpg', duration: 177000, playable: true };
  fakeFetch(u => (u.pathname.endsWith('/search')
    ? { tracks: [track, { ...track, trackId: '154150918357520385', id: '154150918357520385', playable: false }] }
    : { ...track, artists: [{ name: 'Imagine Dragons' }] }));
  const found = await music.search('monochrome', 'Demons');
  assert.deepEqual(found.map(v => v.title), ['Imagine Dragons - Demons']);
  assert.deepEqual([found[0].link, found[0].duration, found[0].source], [`https://monochrome.st/track/${id}`, 177000, 'monochrome']);
  const resolved = await music.resolveLink(found[0].link);
  assert.equal(resolved.channel.name, 'Imagine Dragons');
  assert.deepEqual(await music.streamFor(resolved.link), { url: `https://apiv2.monochrome.st/default/track/${id}`, live: false, audio: true, type: 'monochrome' });
});

test('am-hook and Fantastic search their own catalogs and link to their song pages', async () => {
  const music = fresh('music');
  const asked = fakeFetch(() => ({ results: { songs: { data: [
    { id: '1861978106', type: 'songs', attributes: { name: 'Demons', artistName: 'Imagine Dragons', durationInMillis: 177000, artwork: { url: 'https://is1-ssl.mzstatic.com/a/{w}x{h}bb.jpg' } } },
    { id: 'x', type: 'songs', attributes: { name: 'Bad' } }
  ] } } }));
  for (const [source, host] of [['amhook', 'music.zhaarey.cn'], ['fantastic', 'music.1412520.xyz']]) {
    const found = await music.search(source, 'Demons');
    assert.deepEqual(found.map(v => [v.title, v.source, v.duration]), [['Imagine Dragons - Demons', source, 177000]]);
    assert.equal(found[0].link, `https://${host}/https://music.apple.com/us/song/_/1861978106`);
    assert.match(found[0].thumbnail, /320x320bb\.jpg$/);
  }
  assert.deepEqual(asked.map(a => a.url.hostname), ['music.zhaarey.cn', 'music.1412520.xyz']);
});

test('Mixcloud, SoundCloud and Audiomack links get their titles from the site', async () => {
  const music = fresh('music');
  fakeFetch(u => {
    if (u.hostname === 'api.mixcloud.com') return { key: '/dj/show/', name: 'Show', audio_length: 3600, user: { name: 'DJ' }, pictures: { large: 'https://x.test/p.jpg' } };
    if (u.hostname === 'soundcloud.com') return u.searchParams.get('url').includes('gone') ? 404 : { title: 'bad guy by Billie Eilish', author_name: 'Billie Eilish', thumbnail_url: 'https://x.test/s.jpg' };
    return { title: 'The Song', author_name: 'Singer', thumbnail_url: 'https://i.audiomack.com/singer/a.webp' };
  });
  const mix = await music.resolveLink('https://www.mixcloud.com/dj/show/');
  assert.deepEqual([mix.title, mix.duration, mix.channel.name], ['Show', 3600000, 'DJ']);
  assert.equal((await music.resolveLink('https://soundcloud.com/billieeilish/bad-guy')).title, 'Billie Eilish - bad guy');
  await assert.rejects(music.resolveLink('https://soundcloud.com/a/gone'), /isn't there/);
  const am = await music.resolveLink('https://audiomack.com/embed/singer/song/the-song');
  assert.deepEqual([am.title, am.link], ['Singer - The Song', 'https://audiomack.com/singer/song/the-song']);
  assert.match(am.thumbnail, /format=jpg$/); // Unity can't show WebP
  await assert.rejects(music.resolveLink('https://example.com/a'), /isn't a link/);
});

test('Archive music: songs in albums and packs, with names that lyrics can be found by', async () => {
  const items = {
    pack: { mediatype: 'audio', title: 'Karaoke Pack', collection: ['opensource_audio'] },
    one: { mediatype: 'audio', title: 'Band - Bright Song', collection: ['opensource_audio'] },
    bad: { mediatype: 'audio', title: 'Bright Song', collection: ['opensource_audio'], 'access-restricted-item': 'true' }
  };
  const files = {
    pack: [
      { name: 'SF337-02 - Singer - Bright Song.mp3', format: 'VBR MP3', length: '200' },
      { name: 'SF337-02 - Singer - Bright Song.cdg', format: 'Unknown' },
      { name: '03 Other.mp3', format: 'VBR MP3', length: '100', title: 'Other', artist: 'Someone' }
    ],
    one: [{ name: '12345.mp3', format: 'VBR MP3', length: '3:20' }],
    bad: [{ name: 'x.mp3', format: 'VBR MP3', length: '10' }]
  };
  let query = '';
  fakeFetch(u => {
    if (u.pathname.includes('advancedsearch')) {
      query = u.searchParams.get('q');
      return { response: { docs: Object.keys(items).map(identifier => ({ identifier, ...items[identifier] })) } };
    }
    const id = u.pathname.split('/').pop();
    return { metadata: items[id], files: files[id] };
  });
  const archive = fresh('archive');
  const found = await archive.searchAudio('bright song');
  assert.match(query, /mediatype:\(audio OR etree\)/);
  assert.ok(found.some(v => v.title === 'Singer - Bright Song' && v.duration === 200000), JSON.stringify(found));
  assert.ok(found.some(v => v.title === 'Band - Bright Song'));
  assert.ok(!found.some(v => /Other/.test(v.title)), 'only the songs that fit');
  assert.equal(archive.isMatureMeta(items.one), false);
  assert.equal(archive.isMatureMeta({ ...items.one, mediatype: 'movies' }), true); // films keep to the collections
  assert.equal(archive.isMatureMeta({ ...items.one, subject: 'adult; 18+' }), true);
});

const mux = (extra = {}) => ({
  track: { title: 'Song', artist: 'Queen', duration: 200 }, meta: { level: 'line' },
  lines: [{ text: 'one', start: 1000, end: 2000 }, { text: 'two', start: 3000, end: null }, { text: ' ', start: 4000, end: 5000 }], ...extra
});

test('lrcmux is asked only when LRCLIB has no timed words, and only its right song is used', async () => {
  const lyrics = fresh('lyrics');
  let asked = fakeFetch(u => (u.hostname === 'lrclib.net' ? [] : mux()));
  const found = await lyrics.find('Queen - Song', 200000);
  assert.deepEqual([found.found, found.from, found.lines], [true, 'lrcmux', [[1000, 2000, 'one'], [3000, 4000, 'two']]]);
  const own = asked.find(a => a.url.hostname === 'api.lrcmux.dev');
  assert.deepEqual([own.url.searchParams.get('artist'), own.url.searchParams.get('title')], ['Queen', 'Song']);
  assert.equal(own.headers['user-agent'], 'karaoke-player/1.0'); // only LRCLIB is told which player this is

  asked = fakeFetch(() => [{ id: 1, trackName: 'Tune', artistName: 'Queen', duration: 200, syncedLyrics: '[00:01.00] a\n[00:02.00] b' }]);
  assert.equal((await lyrics.find('Queen - Tune', 200000)).from, 'LRCLIB');
  assert.ok(asked.every(a => a.url.hostname === 'lrclib.net'));

  assert.equal(lyrics.readLrcmux(mux({ track: { title: 'Another', artist: 'Queen', duration: 200 } }), 'Queen - Song', 200), null);
  assert.equal(lyrics.readLrcmux(mux({ track: { title: 'Song', artist: 'Queen', duration: 300 } }), 'Queen - Song', 200), null);
  assert.equal(lyrics.readLrcmux(mux({ lines: [{ text: 'one', start: null }] }), 'Queen - Song', 200), null);
});

test('lrcmux is left alone for a while when it says it is busy', async () => {
  const lyrics = fresh('lyrics');
  const asked = fakeFetch(u => (u.hostname === 'lrclib.net' ? [] : 429));
  await lyrics.find('A - One', 0);
  await lyrics.find('A - Two', 0);
  assert.equal(asked.filter(a => a.url.hostname === 'api.lrcmux.dev').length, 1);
});
