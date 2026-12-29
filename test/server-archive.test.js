'use strict';
// Build verification and side-by-side behavioral parity tests for server/archive.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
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

const REL = 'archive';

test('committed server/archive.js matches fresh build and preserves exports and COLLECTIONS', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'archive target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ARCHIVE_PATH');
  if (!process.env.FVP_TEST_ARCHIVE_PATH) {
    assert.strictEqual(built, fresh, 'server/archive.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/archive.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/archive.js');
  assert.deepStrictEqual(builtMod.exports.COLLECTIONS, origMod.exports.COLLECTIONS);
  assert.deepStrictEqual(builtMod.required, ['https', './cache.js', '../public/media-sources.js']);
});

test('parity: parseSeconds and isMatureMeta across all adult filters and HTML entity edge cases', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ARCHIVE_PATH');
  const o = loadCjsModule(orig, { filename: virtualFilename }).exports;
  const b = loadCjsModule(built, { filename: virtualFilename }).exports;

  const lengths = ['5504.57', '1:31:44', '25:10.5', 'Runtime: 30m 20s', '1h 2m 3s', ['45'], '', null, 'unknown'];
  for (const v of lengths) {
    assert.strictEqual(b.parseSeconds(v), o.parseSeconds(v), `parseSeconds(${JSON.stringify(v)})`);
  }

  const metas = [
    null,
    { collection: ['moviesandfilms'], title: 'Clean' },
    { collection: ['feature_films', 'no-preview'], title: 'Clean' },
    { collection: ['feature_films', 'DEEMPHASIZE'], title: 'Clean' },
    { collection: ['feature_films'], title: 'Clean', subject: 'Drama; 18+' },
    { collection: ['feature_films'], title: 'Lady of Burlesque' },
    { collection: ['feature_films'], title: 'Clean Classic', description: 'Set in a burlesque hall.' },
    { collection: ['feature_films'], title: 'Clean Classic', description: '<p>A rare stag&nbsp;film from 1950</p>' },
    { collection: ['feature_films'], title: 'Night of the Living Dead', subject: 'Horror; Sci-Fi', description: 'Classic zombies.' },
    { collection: 'classic_tv', title: 'Bonanza', description: ['Episode 1'] }
  ];
  for (const m of metas) {
    assert.strictEqual(b.isMatureMeta(m), o.isMatureMeta(m), `isMatureMeta(${JSON.stringify(m)})`);
  }
  assert.strictEqual(b.isMatureMeta(metas[6]), false);
  assert.strictEqual(b.isMatureMeta(metas[7]), true);
  assert.strictEqual(b.isMatureMeta(metas[8]), false);
});

test('parity: search, getItem file ranking, resolveLink/All, isMature, and publicdomainmovie.net https.get', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ARCHIVE_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
      filename: path.join(ROOT, 'server', 'cache.js'),
      globals: { Date: clock.Date }
    }).exports;
    const fetchCalls = [];
    const httpsCalls = [];

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, timeoutMs: init.signal && init.signal.timeoutMs });
      if (url.startsWith('https://archive.org/advancedsearch.php?')) {
        const q = new URL(url).searchParams.get('q');
        if (q.startsWith('title:(nosuch)')) return { ok: true, async json() { return { response: { docs: [] } }; } };
        return {
          ok: true,
          async json() {
            return {
              response: {
                docs: [{
                  identifier: 'night_dead',
                  title: 'Night of the Living Dead',
                  runtime: '1:36:00',
                  year: '1968',
                  collection: ['SciFi_Horror']
                }]
              }
            };
          }
        };
      }
      if (url === 'https://archive.org/metadata/tv_season') {
        return {
          ok: true,
          async json() {
            return {
              metadata: { title: 'Classic Show', collection: ['classic_tv'] },
              files: [
                { name: 'ep10_orig.mp4', format: 'MPEG4', height: '1080', length: '1500' },
                { name: 'ep10_512.mp4', format: '512Kb MPEG4', source: 'derivative', original: 'ep10_orig.mp4', height: '360', length: '1500' },
                { name: 'ep10_h264.mp4', format: 'h.264', source: 'derivative', original: 'ep10_orig.mp4', height: '480', length: '1500', title: 'Episode 10' },
                { name: 'ep2_720.mp4', format: 'MPEG4', height: '720', length: '1400', title: 'Episode 2' },
                { name: 'ep2_private.mp4', format: 'h.264', private: 'true', length: '1400' },
                { name: 'ep2_ogv.ogv', format: 'Ogg Video', length: '1400' }
              ]
            };
          }
        };
      }
      if (url === 'https://archive.org/metadata/dark_item') {
        return { ok: true, async json() { return { is_dark: true, metadata: {}, files: [] }; } };
      }
      if (url === 'https://archive.org/metadata/empty_item') {
        return { ok: true, async json() { return { metadata: { title: 'Audio Only', collection: ['feature_films'] }, files: [] }; } };
      }
      return { ok: false, status: 500 };
    };

    const fakeHttps = {
      get(url, opts, cb) {
        const destroyed = [];
        httpsCalls.push({ url, opts, destroyed });
        const req = new EventEmitter();
        req.destroy = err => { destroyed.push(err ? err.message : 'req'); };
        const res = new EventEmitter();
        res.statusCode = url.includes('bad-status') ? 404 : 200;
        res.setEncoding = () => {};
        res.resume = () => {};
        res.destroy = () => { destroyed.push('res'); res.emit('close'); };
        Promise.resolve().then(() => {
          cb(res);
          if (res.statusCode !== 200) return;
          if (url.includes('huge-page')) {
            res.emit('data', '<a href="movie.php?id=tv_season&amp;type=.mp4"></a>' + 'x'.repeat(500001));
            if (!destroyed.length) res.emit('close');
          } else if (url.includes('no-movie')) {
            res.emit('data', '<html>nothing</html>');
            res.emit('close');
          } else {
            res.emit('data', '<script>"movie.php?id=tv_season\\u0026type=.mp4"</script>');
            res.emit('close');
          }
        });
        return req;
      }
    };

    const { exports: arch } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { https: fakeHttps, './cache.js': cacheMod },
      globals: { Date: clock.Date, fetch: fakeFetch, AbortSignal: { timeout: ms => ({ timeoutMs: ms }) } }
    });

    const out = {};
    out.searchBlank = await arch.search('!!!');
    out.searchTitle = await arch.search('Night Dead');
    out.searchBroadFallback = await arch.search('nosuch');

    // getItem + resolveLink + resolveLinkAll + direct file + isMature
    out.item = await arch.getItem('tv_season');
    out.resolveOne = await arch.resolveLink('https://archive.org/details/tv_season');
    out.resolveAll = await arch.resolveLinkAll('https://archive.org/details/tv_season');
    out.resolveDirectFile = await arch.resolveLink('https://archive.org/download/tv_season/ep10_orig.mp4');
    out.matureClean = await arch.isMature('https://archive.org/details/tv_season');

    // publicdomainmovie.net pages (normal, >500KB truncation destroy, missing movie, 404)
    out.pdmOk = await arch.resolveLink('https://publicdomainmovie.net/movie/classic-show');
    out.pdmHuge = await arch.resolveLink('https://publicdomainmovie.net/movie/huge-page');
    try { await arch.resolveLink('https://publicdomainmovie.net/movie/no-movie'); } catch (e) { out.pdmNoMovie = e.message; }
    try { await arch.resolveLink('https://publicdomainmovie.net/movie/bad-status'); } catch (e) { out.pdmBadStatus = e.message; }

    // Error cases
    try { await arch.getItem('bad/id'); } catch (e) { out.badId = e.message; }
    try { await arch.getItem('dark_item'); } catch (e) { out.darkErr = e.message; }
    try { await arch.resolveLink('https://archive.org/details/empty_item'); } catch (e) { out.emptyErr = e.message; }
    try { await arch.isMature('https://example.com/nope'); } catch (e) { out.notArchErr = e.message; }

    return { out, fetchCalls, httpsCalls };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  // Natural sort: ep2 before ep10; h.264 ranked above 512kb and orig
  assert.strictEqual(b.out.item.files[0].name, 'ep2_720.mp4');
  assert.strictEqual(b.out.item.files[1].name, 'ep10_h264.mp4');
  // resolveLink on multi-file item uses item title alone; resolveLinkAll includes episode title
  assert.strictEqual(b.out.resolveOne.title, 'Classic Show');
  assert.strictEqual(b.out.resolveAll[1].title, 'Classic Show - Episode 10');
  // >500KB page triggered res.destroy()
  assert.ok(b.httpsCalls.some(c => c.url.includes('huge-page') && c.destroyed.includes('res')));
});
