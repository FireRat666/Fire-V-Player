'use strict';
// Build verification and side-by-side behavioral parity tests for server/loc.js.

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

const REL = 'loc';

test('committed server/loc.js matches fresh build and preserves exports and REGISTRY', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'loc target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_LOC_PATH');
  if (!process.env.FVP_TEST_LOC_PATH) {
    assert.strictEqual(built, fresh, 'server/loc.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/loc.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/loc.js');
  assert.deepStrictEqual(builtMod.exports.REGISTRY, origMod.exports.REGISTRY);
  assert.strictEqual(builtMod.exports.REGISTRY.length, 18);
});

test('parity: fileFor, listSource, resolveLink (registry, mbrs, MODS, JSON API, handle, direct), and loadList', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_LOC_PATH');

  async function runScenario(source) {
    const clock = createFakeClock(1_700_000_000_000);
    const cacheMod = loadCjsModule(fs.readFileSync(path.join(ROOT, 'server', 'cache.js'), 'utf8'), {
      filename: path.join(ROOT, 'server', 'cache.js'),
      globals: { Date: clock.Date }
    }).exports;

    const fetchCalls = [];
    const existingTiles = new Set([
      'https://tile.loc.gov/storage-services/service/mbrs/ntscrm/00063365/00063365.mp4',
      'https://tile.loc.gov/storage-services/service/mbrs/ntscrm/12345678/12345678.mp4',
      'https://tile.loc.gov/storage-services/service/mbrs/westhpp/9999/9999.mp4',
      'https://tile.loc.gov/storage-services/service/mbrs/ntscrm/88888888/88888888.mp4'
    ]);

    const fakeFetch = async (url, init) => {
      fetchCalls.push({ url, method: init.method || 'GET', timeoutMs: init.signal && init.signal.timeoutMs });
      if (init.method === 'HEAD') {
        return { ok: existingTiles.has(url), status: existingTiles.has(url) ? 200 : 404 };
      }
      if (url === 'https://lccn.loc.gov/mbrs12345678/mods') {
        return {
          ok: true,
          async text() {
            return '<mods><titleInfo type="alternative"><title>Ignored</title></titleInfo>'
              + '<titleInfo><nonSort>The </nonSort><title>Great &#x26; Old &quot;Film&quot;</title></titleInfo></mods>';
          }
        };
      }
      if (url === 'https://lccn.loc.gov/00694425/mods') {
        return {
          ok: true,
          async text() {
            return '<mods><identifier>https://hdl.loc.gov/loc.mbrsmi/westhpp.9999</identifier></mods>';
          }
        };
      }
      if (url === 'https://lccn.loc.gov/2017000001/mods') {
        return { ok: false, status: 403 };
      }
      if (url === 'https://www.loc.gov/item/2017000001/?fo=json') {
        return {
          ok: true,
          async json() {
            return {
              item: { title: 'From JSON API' },
              resources: [{
                video: 'https://other.example/not-tile.mp4',
                files: [[
                  { url: 'https://tile.loc.gov/storage-services/service/mbrs/ntscrm/88888888/88888888.webm', mimetype: 'video/webm' },
                  { url: 'https://tile.loc.gov/storage-services/service/mbrs/ntscrm/88888888/88888888.mp4', mimetype: 'video/mp4' }
                ]]
              }]
            };
          }
        };
      }
      if (url === 'https://www.loc.gov/free-to-use/early-cinema/?fo=json') {
        return {
          ok: true,
          async json() {
            return {
              title: 'Early &amp; Silent Cinema',
              content: {
                gallery: [
                  { link: '/item/mbrs00063365/', title: 'Override Title', image: '/static/p1.jpg' },
                  { link: 'https://www.loc.gov/item/mbrs00063365/', title: 'Duplicate Ignored', image: '/dup.jpg' },
                  { link: '/item/2017000001/', title: '', image: 'https://cdn.example/img.jpg' },
                  { link: '/item/99999999/', title: 'Not A Film', image: 'http://insecure.example/x.jpg' }
                ]
              }
            };
          }
        };
      }
      return { ok: false, status: 404 };
    };

    const { exports: loc } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { './cache.js': cacheMod },
      globals: { Date: clock.Date, fetch: fakeFetch, AbortSignal: { timeout: ms => ({ timeoutMs: ms }) } }
    });

    const out = {};
    out.fileFor1 = loc.fileFor('ntscrm.00063365');
    out.fileFor2 = loc.fileFor('westhpp', '2122');

    // listSource
    out.listValid = loc.listSource(new URL('https://www.loc.gov/free-to-use/early-cinema/'));
    out.listInvalid = [
      loc.listSource(new URL('https://example.com/free-to-use/early-cinema/')),
      loc.listSource(new URL('https://loc.gov/free-to-use/a/b/')),
      loc.listSource(new URL('https://loc.gov/free-to-use/BAD_UPPER/'))
    ];

    // resolveLink variants
    try { await loc.resolveLink('https://example.com/a.mp4'); } catch (e) { out.notLoc = e.message; }
    out.directReg = await loc.resolveLink('https://tile.loc.gov/storage-services/service/mbrs/ntscrm/00063365/00063365.mp4');
    out.directOther = await loc.resolveLink('https://tile.loc.gov/storage-services/service/mbrs/other/custom_film.mp4');
    out.handleOk = await loc.resolveLink('https://hdl.loc.gov/loc.mbrsmi/ntscrm.00063365');
    try { await loc.resolveLink('https://hdl.loc.gov/loc.mbrsmi/ntscrm.00000000'); } catch (e) { out.handleMissing = e.message; }
    out.itemReg = await loc.resolveLink('https://www.loc.gov/item/mbrs00063365/');
    out.itemMbrsMods = await loc.resolveLink('https://www.loc.gov/item/mbrs12345678/');
    out.itemModsHandle = await loc.resolveLink('https://lccn.loc.gov/00694425');
    out.itemApiFallback = await loc.resolveLink('https://www.loc.gov/item/2017000001/');
    try { await loc.resolveLink('https://www.loc.gov/item/99999999/'); } catch (e) { out.itemMissing = e.message; }

    // loadList: built-in Registry page (no ?fo=json fetch!), custom page, blocked custom page
    out.registryList = await loc.loadList({ url: 'https://www.loc.gov/free-to-use/public-domain-films-from-the-national-film-registry/' });
    out.customList = await loc.loadList({ url: 'https://www.loc.gov/free-to-use/early-cinema/' });
    try {
      await loc.loadList({ url: 'https://www.loc.gov/free-to-use/blocked-page/' });
    } catch (e) {
      out.blockedListErr = e.message;
    }

    return { out, fetchCalls };
  }

  const b = await runScenario(built);
  const o = await runScenario(orig);
  assert.deepStrictEqual(b, o);
  assert.strictEqual(b.out.itemMbrsMods.title, 'The Great & Old "Film"');
  assert.strictEqual(b.out.itemApiFallback.title, 'From JSON API');
  assert.strictEqual(b.out.customList.title, 'Early & Silent Cinema');
  assert.strictEqual(b.out.customList.items.length, 2);
});
