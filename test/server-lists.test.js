'use strict';
// Build verification and side-by-side behavioral parity tests for server/lists.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const zlib = require('node:zlib');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock
} = require('./server-harness.js');

const REL = 'lists';

function makeListsEnv(source, { clock, dnsLookup, httpHandler, mocks = {} }) {
  const { virtualFilename } = readServerSources(REL, 'FVP_TEST_LISTS_PATH');

  function makeHttpLib(proto) {
    return {
      request(u, opts, cb) {
        const req = new EventEmitter();
        req.end = () => {
          const host = u.hostname.replace(/^\[|\]$/g, '');
          const runAfterLookup = () => {
            try {
              const reply = httpHandler(proto, u, opts);
              if (reply && reply.error) {
                queueMicrotask(() => req.emit('error', reply.error));
                return;
              }
              const res = new PassThrough();
              res.statusCode = reply.status ?? 200;
              res.headers = reply.headers || {};
              queueMicrotask(() => {
                cb(res);
                if (reply.body !== undefined && reply.body !== null) {
                  res.end(Buffer.isBuffer(reply.body) ? reply.body : Buffer.from(reply.body));
                } else {
                  res.end();
                }
              });
            } catch (e) {
              queueMicrotask(() => req.emit('error', e));
            }
          };
          if (typeof opts.lookup === 'function') {
            opts.lookup(host, { all: false }, err => {
              if (err) queueMicrotask(() => req.emit('error', err));
              else runAfterLookup();
            });
          } else {
            runAfterLookup();
          }
        };
        return req;
      }
    };
  }

  const defaultMocks = {
    dns: {
      lookup: dnsLookup || ((hostname, opts, cb) => {
        if (typeof opts === 'function') { cb = opts; opts = {}; }
        cb(null, [{ address: '93.184.216.34', family: 4 }]);
      })
    },
    http: makeHttpLib('http:'),
    https: makeHttpLib('https:'),
    './media.js': {
      sniffRadio: async () => null,
      resolveMediaLink: async l => ({ title: 'Media Item', thumbnail: '', duration: 1000, link: l })
    },
    './streaming.js': {
      listSource: u => {
        const h = u.hostname.toLowerCase().replace(/^www\./, '');
        const p = u.pathname.split('/').filter(Boolean);
        if (h === 'tubitv.com' && p[0] === 'series' && /^\d+$/.test(p[1] || '')) {
          return { kind: 'streaming', site: 'tubi-series', id: p[1], name: 'Tubi series' };
        }
        return null;
      },
      loadList: async s => ({
        title: `Series ${s.id}`,
        items: [{ title: 'Ep 1', thumbnail: '', duration: 1000, link: `https://tubitv.com/tv-shows/${s.id}1` }],
        partial: s.id === '999',
        truncated: false
      })
    },
    './archive.js': {
      isMatureMeta: meta => !!(meta && String(meta.subject || '').includes('18+'))
    },
    './radio.js': {
      looksLikeRadio: text => /^\s*\[playlist\]/i.test(String(text || ''))
    },
    './loc.js': {
      listSource: u => (u.hostname.endsWith('loc.gov') && u.pathname.startsWith('/free-to-use/') ? { kind: 'loc', url: u.href, name: 'LOC' } : null),
      loadList: async () => ({ title: 'LOC List', items: [{ title: 'LOC 1', thumbnail: '', duration: 0, link: 'https://tile.loc.gov/1.mp4' }] })
    },
    './eso.js': {
      listSource: u => (u.hostname.endsWith('eso.org') && u.pathname.includes('/archive/') ? { kind: 'eso', site: 'eso', path: u.pathname, name: 'ESO' } : null),
      loadList: async () => ({ title: 'ESO List', items: [{ title: 'ESO 1', thumbnail: '', duration: 0, link: 'https://cdn.eso.org/1.mp4' }] })
    },
    './youtube/youtubeiService.js': {
      getInnertube: async () => ({
        async getPlaylist() { throw new Error('not mocked'); }
      })
    },
    './youtube/scraper.js': class FakeScraper {
      async getVideoByUrl(url) {
        return { title: `YT ${url.slice(-11)}`, thumbnail: '', duration: 120000 };
      }
    }
  };

  return loadCjsModule(source, {
    filename: virtualFilename,
    mocks: { ...defaultMocks, ...mocks },
    globals: {
      Date: clock.Date,
      AbortSignal: { timeout: ms => ({ timeoutMs: ms }) }
    }
  }).exports;
}

test('committed server/lists.js matches fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'lists target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_LISTS_PATH');
  if (!process.env.FVP_TEST_LISTS_PATH) {
    assert.strictEqual(built, fresh, 'server/lists.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/lists.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/lists.js');
  assert.deepStrictEqual(builtMod.required, [
    'dns', 'net', 'http', 'https', 'zlib', 'stream',
    '../public/media-sources.js', './media.js', './streaming.js', './archive.js',
    './radio.js', './loc.js', './eso.js', './youtube/youtubeiService.js', './youtube/scraper.js'
  ]);
  assert.strictEqual(builtMod.exports.MAX_ITEMS, 300);
  assert.strictEqual(builtMod.exports.errorMessage(new builtMod.exports.ListError('custom')), 'custom');
  assert.strictEqual(builtMod.exports.errorMessage(new Error('secret')), 'Could not load that playlist.');
});

test('parity: isPrivateAddress SSRF matrix, parseLinkList, parseDriveFolderPage, youtubePlaylistId, and listSource', () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_LISTS_PATH');

  function run(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const l = makeListsEnv(source, { clock });

    const ips = [
      // Private / reserved IPv4
      '0.0.0.1', '10.0.0.1', '127.0.0.1', '169.254.169.254',
      '172.16.0.1', '172.31.255.255', '192.168.1.1',
      '100.64.0.1', '100.127.255.255', '198.18.0.1', '198.19.255.255',
      '224.0.0.1', '240.0.0.1', '255.255.255.255',
      // Public IPv4 boundaries
      '1.1.1.1', '8.8.8.8', '172.15.255.255', '172.32.0.1',
      '100.63.255.255', '100.128.0.1', '198.17.255.255', '198.20.0.1',
      '169.253.255.255', '223.255.255.255',
      // Private / special IPv6
      '::', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1',
      '::127.0.0.1', '64:ff9b::10.0.0.1', '64:ff9b:1::1', '2002:7f00:1::',
      '2001:0::1', 'fc00::1', 'fd12::1', 'fe80::1%eth0', 'fec0::1', 'ff02::1',
      // Invalid / malformed -> treated as private
      'not-an-ip', '1::2::3', '1:2:3:4:5:6:7::8', '::ffff:999.0.0.1',
      // Public IPv6
      '2606:4700:4700::1111', '::ffff:8.8.8.8', '64:ff9b::8.8.8.8', '2002:0808:0808::'
    ];
    const priv = Object.fromEntries(ips.map(ip => [ip, l.isPrivateAddress(ip)]));

    const parsedList = l.parseLinkList(
      '\ufeff#PLAYLIST:Movie Night\n' +
      '# a comment\n' +
      '#EXTINF:120,Opening Clip\n' +
      'https://youtu.be/dQw4w9WgXcQ\n' +
      'https://example.com/a.mp4 — Inline Title!\n' +
      'Prefix Title | rtspt://stream.vrcdn.live/live/show\n'
    );

    const parsedDrive = l.parseDriveFolderPage(
      '<title>My &amp; Videos</title>' +
      '<div class="flip-entry" id="entry-vid1"><div class="flip-entry-title">Clip &quot;1&quot;.mp4</div><img src="/type/video/mp4"></div>' +
      '<div class="flip-entry" id="entry-sub1"><div class="flip-entry-title">Subfolder</div><span aria-label="Folder"></span></div>'
    );

    const ytIds = [
      'PL1234567890ab',
      'OLAK5uy_1234567890',
      'LL1234567890ab',
      'RD1234567890ab',
      'https://www.youtube.com/playlist?list=PL1234567890ab',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=LL1234567890ab',
      'https://example.com/playlist?list=PL1234567890ab'
    ].map(x => l.youtubePlaylistId(x));

    const srcUrls = [
      'https://docs.google.com/document/d/docId1234567890/edit',
      'https://drive.google.com/drive/folders/folderId1234567890',
      'https://drive.google.com/embeddedfolderview?id=folderId1234567890',
      'https://drive.google.com/file/d/fileId1234567890/view',
      'https://drive.google.com/open?id=fileId1234567890',
      'https://archive.org/details/night_dead',
      'https://www.dropbox.com/s/abc/my%20list.txt?raw=1',
      'https://dl.dropbox.com/s/abc/list.m3u',
      'https://tubitv.com/series/500',
      'https://www.loc.gov/free-to-use/films/',
      'https://www.eso.org/public/videos/archive/category/fulldome/',
      'https://example.com/playlist.txt',
      'https://example.com/video.mp4',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'not a url'
    ];
    const sources = srcUrls.map(u => ({
      u,
      src: l.listSource(u),
      isList: l.isListSource(u),
      isSingle: l.isSingleLink(u),
      isPlaylist: l.isPlaylistSource(u)
    }));

    return { priv, parsedList, parsedDrive, ytIds, sources };
  }

  const b = run(built);
  const o = run(orig);
  assert.deepStrictEqual(b, o);
  // Explicit security checks on IP boundaries
  assert.strictEqual(b.priv['127.0.0.1'], true);
  assert.strictEqual(b.priv['172.16.0.1'], true);
  assert.strictEqual(b.priv['172.15.255.255'], false);
  assert.strictEqual(b.priv['172.32.0.1'], false);
  assert.strictEqual(b.priv['::ffff:7f00:1'], true);
  assert.strictEqual(b.priv['::ffff:8.8.8.8'], false);
  assert.strictEqual(b.priv['64:ff9b::10.0.0.1'], true);
  assert.strictEqual(b.priv['64:ff9b::8.8.8.8'], false);
  assert.strictEqual(b.priv['2002:7f00:1::'], true);
  assert.strictEqual(b.priv['2002:0808:0808::'], false);
  assert.strictEqual(b.priv['2001:0::1'], true);
  assert.strictEqual(b.priv['fe80::1%eth0'], true);
  assert.strictEqual(b.priv['2606:4700:4700::1111'], false);
  assert.strictEqual(b.ytIds[2], 'LL1234567890ab');
  assert.strictEqual(b.ytIds[5], null);
});

test('parity: fetchPublic SSRF blocking, DNS lookup check, redirects, httpsOnly, and decompression', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_LISTS_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const reqLog = [];

    const dnsLookup = (hostname, opts, cb) => {
      if (typeof opts === 'function') { cb = opts; opts = {}; }
      if (hostname === 'rebind.example') return cb(null, [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }]);
      if (hostname === 'nxdomain.example') return cb(new Error('ENOTFOUND'));
      return cb(null, [{ address: '93.184.216.34', family: 4 }]);
    };

    const httpHandler = (proto, u, opts) => {
      reqLog.push({ proto, href: u.href });
      if (u.pathname === '/gzip') {
        return { status: 200, headers: { 'content-encoding': 'gzip', 'content-type': 'text/plain' }, body: zlib.gzipSync('hello gzip') };
      }
      if (u.pathname === '/deflate') {
        return { status: 200, headers: { 'content-encoding': 'deflate' }, body: zlib.deflateSync('hello deflate') };
      }
      if (u.pathname === '/br') {
        return { status: 200, headers: { 'content-encoding': 'br' }, body: zlib.brotliCompressSync('hello brotli') };
      }
      if (u.pathname === '/204') {
        return { status: 204, headers: {} };
      }
      if (u.pathname === '/abort') {
        const err = new Error('aborted');
        err.name = 'AbortError';
        return { error: err };
      }
      if (u.pathname.startsWith('/hop/')) {
        const n = Number(u.pathname.slice(5));
        if (n > 0) return { status: 302, headers: { location: `/hop/${n - 1}` } };
        return { status: 200, headers: { 'content-type': 'text/plain' }, body: 'arrived' };
      }
      if (u.pathname === '/redir-private') {
        return { status: 302, headers: { location: 'http://127.0.0.1/secret' } };
      }
      if (u.pathname === '/redir-http') {
        return { status: 301, headers: { location: 'http://public.example/final' } };
      }
      if (u.pathname === '/final') {
        return { status: 200, headers: {}, body: 'plain' };
      }
      return { status: 404, headers: {} };
    };

    const l = makeListsEnv(source, { clock, dnsLookup, httpHandler });
    const tryFetch = async (url, opts) => {
      try {
        const r = await l.fetchPublic(url, opts);
        return { ok: true, status: r.status, finalUrl: r.finalUrl, encoding: r.headers.get('content-encoding'), text: await r.text() };
      } catch (e) {
        return { ok: false, isListError: e instanceof l.ListError, error: e.message };
      }
    };

    const out = {};
    out.ftp = await tryFetch('ftp://public.example/a');
    out.localhost = await tryFetch('http://localhost/a');
    out.subLocalhost = await tryFetch('http://a.localhost/a');
    out.dotLocal = await tryFetch('http://printer.local/a');
    out.dotInternal = await tryFetch('http://meta.internal/a');
    out.privV4 = await tryFetch('http://127.0.0.1/a');
    out.privV6 = await tryFetch('http://[::1]/a');
    out.dnsRebind = await tryFetch('https://rebind.example/a');
    out.dnsNotFound = await tryFetch('https://nxdomain.example/a');
    out.gzip = await tryFetch('https://public.example/gzip');
    out.deflate = await tryFetch('https://public.example/deflate');
    out.br = await tryFetch('https://public.example/br');
    out.noContent = await tryFetch('https://public.example/204');
    out.abort = await tryFetch('https://public.example/abort');
    out.hops5Ok = await tryFetch('https://public.example/hop/5');
    out.hops6Fail = await tryFetch('https://public.example/hop/6');
    out.redirPrivate = await tryFetch('https://public.example/redir-private');
    out.redirHttpAllowed = await tryFetch('https://public.example/redir-http', { httpsOnly: false });
    out.redirHttpBlocked = await tryFetch('https://public.example/redir-http', { httpsOnly: true });

    return { out, reqLog };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.ftp.ok, false);
  assert.strictEqual(b.out.localhost.ok, false);
  assert.strictEqual(b.out.dnsRebind.ok, false);
  assert.strictEqual(b.out.gzip.text, 'hello gzip');
  assert.strictEqual(b.out.gzip.encoding, null);
  assert.strictEqual(b.out.deflate.text, 'hello deflate');
  assert.strictEqual(b.out.br.text, 'hello brotli');
  assert.strictEqual(b.out.noContent.status, 204);
  assert.strictEqual(b.out.abort.error, 'That link took too long to answer.');
  assert.strictEqual(b.out.hops5Ok.ok, true);
  assert.strictEqual(b.out.hops5Ok.finalUrl, 'https://public.example/hop/0');
  assert.strictEqual(b.out.hops6Fail.error, 'That link redirects too many times.');
  assert.strictEqual(b.out.redirPrivate.error, 'That link is not on the public internet.');
  assert.strictEqual(b.out.redirHttpAllowed.ok, true);
  assert.strictEqual(b.out.redirHttpBlocked.error, 'That link redirects away from https.');
  // SSRF blocked URLs must NEVER reach http.request!
  assert.ok(!b.reqLog.some(r => r.href.includes('127.0.0.1') || r.href.includes('localhost')));
});

test('parity: loadList, loadAny, youtubePlaylist, archiveItem, driveFolder, size/binary limits, and partial TTL', async () => {
  const { orig, built } = readServerSources(REL, 'FVP_TEST_LISTS_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    let partialLoads = 0;

    const httpHandler = (proto, u) => {
      if (u.href === 'https://lists.example/mixed.txt') {
        return {
          status: 200,
          headers: {
            'content-type': 'text/plain',
            'content-disposition': "attachment; filename*=UTF-8''My%20Mix.txt"
          },
          body: [
            '#EXTINF:0,Custom YT Title',
            'https://youtu.be/aaaaaaaaaaa',
            'https://www.youtube.com/watch?v=aaaaaaaaaaa', // duplicate -> skipped
            'https://www.youtube.com/watch?v=failvideo01', // fails -> dropped
            'https://tubitv.com/series/500',
            'https://www.loc.gov/free-to-use/films/',
            'https://www.eso.org/public/videos/archive/category/fulldome/',
            'https://archive.org/details/classic_item',
            'https://radio-sniff.example/live Custom Radio',
            'https://example.com/clip.mp4 Clip Title',
            'https://unrecognized-page.example/foo' // dropped
          ].join('\n')
        };
      }
      if (u.href === 'https://lists.example/exact256k.txt') {
        const line = 'https://example.com/a.mp4\n';
        const pad = '#' + 'a'.repeat(256 * 1024 - line.length - 2) + '\n';
        return { status: 200, headers: { 'content-type': 'text/plain' }, body: pad + line };
      }
      if (u.href === 'https://lists.example/over256k.txt') {
        return { status: 200, headers: { 'content-type': 'text/plain' }, body: 'a'.repeat(256 * 1024 + 1) };
      }
      if (u.href === 'https://lists.example/html.txt') {
        return { status: 200, headers: { 'content-type': 'text/plain' }, body: '  <!DOCTYPE html><html>Sign in</html>' };
      }
      if (u.href === 'https://lists.example/bin-stream') {
        // application/octet-stream with >2% control bytes -> media file -> sniffRadio!
        return { status: 200, headers: { 'content-type': 'application/octet-stream' }, body: Buffer.alloc(600, 0x01) };
      }
      if (u.href === 'https://lists.example/radio.m3u') {
        return { status: 200, headers: { 'content-type': 'audio/x-mpegurl' }, body: '#EXTM3U\nhttp://r.example:8000/\n' };
      }
      if (u.href === 'https://lists.example/301.txt') {
        const lines = Array.from({ length: 301 }, (_, i) => `https://example.com/v${i}.mp4`).join('\n');
        return { status: 200, headers: { 'content-type': 'text/plain' }, body: lines };
      }
      if (u.href === 'https://lists.example/403.txt') {
        return { status: 403, headers: {} };
      }
      if (u.href === 'https://lists.example/404.txt') {
        return { status: 404, headers: {} };
      }
      if (u.href === 'https://archive.org/metadata/classic_item') {
        return {
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            metadata: { title: ['Classic Show'], subject: '18+' },
            files: [
              { name: 'ep2.ogv', original: 'ep2.mp4', length: '1:30' },
              { name: 'ep2.mp4', length: '90.4', title: 'Episode Two' },
              { name: 'ep10.webm', length: '120' },
              { name: 'ep1.ia.mp4', length: '60' },
              { name: '__ia_thumb.mp4', length: '5' }
            ]
          })
        };
      }
      if (u.href === 'https://drive.google.com/embeddedfolderview?id=folderId1234567890') {
        return {
          status: 200,
          headers: { 'content-type': 'text/html' },
          body: '<title>Drive Movies</title>' +
            '<div class="flip-entry" id="entry-id10"><div class="flip-entry-title">Part 10.mp4</div><img src="/type/video/mp4"></div>' +
            '<div class="flip-entry" id="entry-id2"><div class="flip-entry-title">Part 2.mp3</div><img src="/type/audio/mpeg"></div>' +
            '<div class="flip-entry" id="entry-doc"><div class="flip-entry-title">Notes.txt</div><img src="/type/text/plain"></div>'
        };
      }
      return { status: 404, headers: {} };
    };

    const l = makeListsEnv(source, {
      clock,
      httpHandler,
      mocks: {
        './media.js': {
          sniffRadio: async link => {
            if (link.includes('radio-sniff') || link.includes('bin-stream') || link.includes('radio.m3u')) {
              return { title: 'Sniffed Station (radio)', thumbnail: '', duration: 0, link: `${link}#radio` };
            }
            return null;
          },
          resolveMediaLink: async link => ({ title: 'Resolved Media', thumbnail: '', duration: 5000, link, mature: false })
        },
        './radio.js': {
          looksLikeRadio: (text, type) => /mpegurl/i.test(String(type || '')) && /#EXTM3U/.test(String(text || ''))
        },
        './streaming.js': {
          listSource: u => {
            const h = u.hostname.toLowerCase().replace(/^www\./, '');
            const p = u.pathname.split('/').filter(Boolean);
            if (h === 'tubitv.com' && p[0] === 'series' && /^\d+$/.test(p[1] || '')) {
              return { kind: 'streaming', site: 'tubi-series', id: p[1], name: 'Tubi series' };
            }
            return null;
          },
          loadList: async s => {
            if (s.id === '999') partialLoads++;
            return {
              title: `Series ${s.id}`,
              items: [{ title: 'Ep 1', thumbnail: '', duration: 1000, link: `https://tubitv.com/tv-shows/${s.id}1` }],
              partial: s.id === '999',
              truncated: false
            };
          }
        },
        './youtube/youtubeiService.js': {
          getInnertube: async () => ({
            async getPlaylist(id) {
              if (id === 'PLfail000000000') throw new Error('private');
              return {
                info: { title: { text: 'My YT Playlist' } },
                items: [
                  { id: '11111111111', title: { text: 'Vid 1' }, duration: { text: '1:02:03' }, thumbnails: [{ url: 'https://t/1.jpg' }] },
                  { videoId: '22222222222', metadata: { title: 'Vid 2' }, duration: { seconds: 45 }, thumbnail: { url: 'https://t/2.jpg' } }
                ],
                has_continuation: true,
                async getContinuation() {
                  return {
                    items: [
                      {
                        content_id: '33333333333',
                        title: { toString: () => 'Vid 3' },
                        content_image: {
                          overlays: [{ type: 'ThumbnailBottomOverlayView', badges: [{ text: '2:30' }] }],
                          image: [{ url: 'https://t/3.jpg' }]
                        }
                      },
                      { id: '44444444444', title: '', duration: 'bad' }
                    ],
                    has_continuation: false
                  };
                }
              };
            }
          })
        },
        './youtube/scraper.js': class FakeScraper {
          async getVideoByUrl(url) {
            if (url.includes('failvideo01')) throw new Error('unavailable');
            return { title: `Scraped ${url.slice(-11)}`, thumbnail: '', duration: 60000 };
          }
        }
      }
    });

    const tryCall = async fn => {
      try { return { ok: true, value: await fn() }; }
      catch (e) { return { ok: false, isListError: e instanceof l.ListError, error: e.message }; }
    };

    const out = {};
    out.mixed = await l.loadList('https://lists.example/mixed.txt');
    out.exact256k = await tryCall(() => l.loadList('https://lists.example/exact256k.txt'));
    out.over256k = await tryCall(() => l.loadList('https://lists.example/over256k.txt'));
    const list301 = await l.loadList('https://lists.example/301.txt');
    out.list301Summary = { count: list301.items.length, truncated: list301.truncated };
    out.htmlErr = await tryCall(() => l.loadList('https://lists.example/html.txt'));
    out.err403 = await tryCall(() => l.loadList('https://lists.example/403.txt'));
    out.err404 = await tryCall(() => l.loadList('https://lists.example/404.txt'));
    out.binRadio = await l.loadList('https://lists.example/bin-stream');
    out.m3uRadio = await l.loadList('https://lists.example/radio.m3u');
    out.drive = await l.loadList('https://drive.google.com/drive/folders/folderId1234567890');
    out.ytPlaylist = await l.loadAny('PL1234567890ab', 3);
    out.ytPlaylistFail = await tryCall(() => l.loadAny('PLfail000000000'));
    out.singleLink = await l.loadAny('https://example.com/single.mp4');

    // Partial list TTL shortening (PARTIAL_LIST_TTL = 60s instead of LIST_TTL = 5 min!)
    await l.loadList('https://tubitv.com/series/999');
    clock.advance(30 * 1000);
    await l.loadList('https://tubitv.com/series/999');
    const loadsAt30s = partialLoads;
    clock.advance(31 * 1000);
    await l.loadList('https://tubitv.com/series/999');
    const loadsAfter61s = partialLoads;

    return { out, loadsAt30s, loadsAfter61s };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.mixed.title, 'My Mix');
  assert.strictEqual(b.out.mixed.dropped, 2);
  assert.strictEqual(b.out.exact256k.ok, true);
  assert.strictEqual(b.out.over256k.error, 'That list file is too big (256 KB at most).');
  assert.deepStrictEqual(b.out.list301Summary, { count: 300, truncated: true });
  assert.strictEqual(b.out.htmlErr.ok, false);
  assert.strictEqual(b.out.binRadio.station, true);
  assert.strictEqual(b.out.m3uRadio.station, true);
  assert.deepStrictEqual(b.out.drive.items.map(i => i.title), ['Part 2', 'Part 10']);
  assert.strictEqual(b.out.ytPlaylist.items.length, 3);
  assert.strictEqual(b.out.ytPlaylist.truncated, true);
  assert.strictEqual(b.out.ytPlaylist.items[0].duration, 3723000);
  assert.strictEqual(b.out.ytPlaylist.items[1].duration, 45000);
  assert.strictEqual(b.out.ytPlaylist.items[2].duration, 150000);
  assert.strictEqual(b.loadsAt30s, 1);
  assert.strictEqual(b.loadsAfter61s, 2);
});
