'use strict';
// Build verification and side-by-side behavioral parity tests for server/eso.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock
} = require('./server-harness.js');

const REL = 'eso';

test('committed server/eso.js matches fresh build and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'eso target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ESO_PATH');
  if (!process.env.FVP_TEST_ESO_PATH) {
    assert.strictEqual(built, fresh, 'server/eso.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/eso.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/eso.js');
  assert.deepStrictEqual(builtMod.exports.SITES, origMod.exports.SITES);
});

test('parity: parseDuration, videoOf, parseVideoPage, parseArchivePage, listSource, resolveLink, loadList, and search', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ESO_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
      filename: path.join(ROOT, 'server', 'cache.js'),
      globals: { Date: clock.Date }
    }).exports;
    const fetchCalls = [];
    const pages = new Map([
      ['https://www.eso.org/public/videos/eso2401a/', {
        status: 200,
        body: '<meta property="og:title" content="Milky &amp; Way"><meta property="og:image" content="http://cdn.eso.org/pic.jpg">'
          + '<td>Duration:</td><td>1 h 05 m 02 s</td>'
          + '<div class="credit">ESO/L. Cal&ccedil;ada<br/>Music: Someone</div>'
          + '<a href="https://cdn.eso.org/videos/medium_podcast/eso2401a.mp4">m</a>'
          + '<a href="https://cdn.eso.org/videos/hd_1080p25_screen/eso2401a.mp4">hd</a>'
          + '<a href="https://cdn.eso.org/videos/dome_preview/eso2401a.mp4">dome</a>'
      }],
      ['https://esahubble.org/videos/heic20.1a/', {
        status: 200,
        body: '<h1>Hubble &#x26; Stars</h1>'
          + '<th>Duration:</th><td>31 m 22 s</td>'
          + '<a href="https://cdn.esahubble.org/archives/videos/hd_and_apple/heic20.1a.m4v">h</a>'
          + '<a href="https://cdn.esahubble.org/archives/videos/ultra_hd/heic20X1a.mp4">dot-escaped</a>'
      }],
      ['https://www.eso.org/public/videos/nofile1/', {
        status: 200,
        body: '<h1>No MP4 Here</h1>'
      }],
      ['https://www.eso.org/public/videos/archive/category/fulldome/?search=nebula', {
        status: 200,
        body: '<h1>Fulldome Shows</h1>'
          + '<div class="caption"><a href="/public/videos/eso2401a/"><span class="title">Archive Title 1</span></a>'
          + '<div class="caption"><a href="/public/videos/nofile1/"><span class="title">No File</span></a>'
          + '<div class="caption"><a href="/public/videos/archive/"><span class="title">Not Video</span></a>'
          + '<a href="list/2/?search=nebula">Next</a>'
      }],
      ['https://www.eso.org/public/videos/archive/category/fulldome/list/2/?search=nebula', {
        status: 200,
        body: '<div class="caption"><a href="/public/videos/eso2401a/"><span class="title">Dup</span></a>'
      }],
      ['https://www.eso.org/public/videos/?search=nebula', {
        status: 200,
        body: '<div class="caption"><a href="/public/videos/eso2401a/"><span class="title">Search Hit</span></a>'
      }],
      ['https://www.eso.org/public/videos/err500/', { status: 500, body: 'fail' }]
    ]);

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init.signal && init.signal.timeoutMs });
      const p = pages.get(url);
      if (!p) return { ok: false, status: 404, async text() { return ''; } };
      return { ok: p.status === 200, status: p.status, async text() { return p.body; } };
    };

    const { exports: eso } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { './cache.js': cacheMod },
      globals: { Date: clock.Date, fetch: fakeFetch, AbortSignal: { timeout: ms => ({ timeoutMs: ms }) } }
    });

    const out = {};
    // parseDuration
    out.durations = ['1 h 05 m 02 s', '31 m 22 s', '45 s', '', null].map(eso.parseDuration);

    // videoOf
    out.videoOf = [
      'https://www.eso.org/public/videos/eso2401a/',
      'https://www.eso.org/public/germany/videos/eso2401a/',
      'https://esahubble.org/videos/heic20.1a/',
      'https://cdn.eso.org/videos/hd_1080p25_screen/eso2401a.mp4',
      'https://cdn.esahubble.org/archives/videos/hd_and_apple/heic20.1a.m4v',
      'https://www.eso.org/public/videos/archive/',
      'https://example.com/videos/x/',
      'not a url'
    ].map(eso.videoOf);

    // listSource
    out.listSources = [
      'https://www.eso.org/public/videos/archive/category/fulldome/?search=nebula#top',
      'https://www.eso.org/public/videos/?search=stars',
      'https://www.eso.org/public/videos/list/2/',
      'https://esahubble.org/videos/archive/category/galaxies/',
      'https://www.eso.org/public/videos/eso2401a/',
      'https://example.com/public/videos/archive/'
    ].map(u => eso.listSource(new URL(u)));

    // parseVideoPage & parseArchivePage directly
    out.parsedEso = eso.parseVideoPage(pages.get('https://www.eso.org/public/videos/eso2401a/').body, 'eso', 'eso2401a');
    out.parsedHubble = eso.parseVideoPage(pages.get('https://esahubble.org/videos/heic20.1a/').body, 'hubble', 'heic20.1a');
    out.parsedArch = eso.parseArchivePage(
      pages.get('https://www.eso.org/public/videos/archive/category/fulldome/?search=nebula').body,
      'eso',
      'https://www.eso.org/public/videos/archive/category/fulldome/?search=nebula'
    );

    // resolveLink
    out.resEso = await eso.resolveLink('https://www.eso.org/public/videos/eso2401a/');
    out.resHubble = await eso.resolveLink('https://esahubble.org/videos/heic20.1a/');
    out.resDirect404Fallback = await eso.resolveLink('https://cdn.eso.org/videos/hd_1080p25_screen/missing_page_vid.mp4');
    try { await eso.resolveLink('https://www.eso.org/public/videos/nofile1/'); } catch (e) { out.errNoMp4 = e.message; }
    try { await eso.resolveLink('https://www.eso.org/public/videos/missing404/'); } catch (e) { out.err404 = e.message; }
    try { await eso.resolveLink('https://www.eso.org/public/videos/err500/'); } catch (e) { out.err500 = e.message; }
    try { await eso.resolveLink('https://example.com/v'); } catch (e) { out.errBadLink = e.message; }

    // loadList & search (normal, fulldome, blank, cached)
    const src = eso.listSource(new URL('https://www.eso.org/public/videos/archive/category/fulldome/?search=nebula'));
    out.loadedList = await eso.loadList(src);
    out.searchBlank = await eso.search('   ');
    out.searchNormal = await eso.search('nebula');
    out.searchFulldome = await eso.search('nebula', true);
    out.searchFulldomeCached = await eso.search('NEBULA', true);

    return { out, fetchCalls };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  // dome_preview wins over hd_1080p25_screen & medium_podcast
  assert.strictEqual(b.out.resEso.link, 'https://cdn.eso.org/videos/dome_preview/eso2401a.mp4');
  // Dot in id escaped so heic20X1a.mp4 wasn't matched
  assert.strictEqual(Object.keys(b.out.parsedHubble.files).length, 1);
  assert.strictEqual(b.out.resHubble.link, 'https://cdn.esahubble.org/archives/videos/hd_and_apple/heic20.1a.m4v');
  assert.strictEqual(b.out.loadedList.title, 'ESO: Fulldome matching "nebula"');
  assert.strictEqual(b.out.searchNormal[0].source, 'eso');
  assert.strictEqual('source' in b.out.loadedList.items[0], false);
});
