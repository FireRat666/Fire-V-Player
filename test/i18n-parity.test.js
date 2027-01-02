'use strict';
// Side-by-side behavioral parity tests for public/i18n.js: runs the ORIGINAL
// script (test/fixtures/i18n.orig.txt) and the TypeScript build (public/i18n.js)
// against identical fakes for localStorage, navigator, script loading (including real
// public/i18n/*.js dictionaries), concurrent switches, cancel(), failures, tr(), and lookup().

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'i18n.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_I18N_PATH || path.join(ROOT, 'public', 'i18n.js'),
  'utf8'
);

const REAL_LANGS = {};
for (const code of ['ja', 'zh', 'fr', 'de', 'es', 'pt']) {
  REAL_LANGS[code] = fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${code}.js`), 'utf8');
}

function createEnv(src, opts = {}) {
  const storage = Object.assign({}, opts.storage || {});
  const storageOps = [];
  const loadCalls = [];
  const warns = [];

  const localStorageObj = {
    getItem(k) {
      if (opts.storageGetThrows) throw new Error('getItem blocked');
      return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null;
    },
    setItem(k, v) {
      if (opts.storageSetThrows) throw new Error('setItem blocked');
      storageOps.push([k, String(v)]);
      storage[k] = String(v);
    }
  };

  const sandbox = {
    window: {},
    localStorage: localStorageObj,
    Map,
    console: {
      warn: (...a) => warns.push(a.map(x => x instanceof Error ? x.message : String(x)).join(' '))
    }
  };
  if (opts.navigator !== undefined) sandbox.navigator = opts.navigator;
  vm.createContext(sandbox);

  if (opts.preloadedLangs) {
    for (const code of opts.preloadedLangs) {
      vm.runInContext(REAL_LANGS[code], sandbox, { filename: `i18n/${code}.js` });
    }
  }
  vm.runInContext(src, sandbox, { filename: 'i18n.js' });

  const FvpI18n = vm.runInContext('FvpI18n', sandbox);
  const FVP_LANGUAGES = vm.runInContext('FVP_LANGUAGES', sandbox);

  const deferreds = {};
  const loadScript = name => {
    loadCalls.push(name);
    if (opts.onLoadScript) return opts.onLoadScript(name, sandbox, deferreds, REAL_LANGS);
    const code = name.replace(/^i18n\//, '');
    if (REAL_LANGS[code]) {
      vm.runInContext(REAL_LANGS[code], sandbox, { filename: `${name}.js` });
      return Promise.resolve(true);
    }
    return Promise.resolve(false);
  };

  const i18n = new FvpI18n(loadScript);

  return {
    sandbox,
    FvpI18n,
    FVP_LANGUAGES,
    i18n,
    storage,
    storageOps,
    loadCalls,
    warns,
    deferreds,
    snapshot(extra = {}) {
      return JSON.parse(JSON.stringify({
        lang: i18n.lang,
        request: i18n.request,
        loadedKeys: Array.from(i18n.loaded.keys()).sort(),
        storage,
        storageOps,
        loadCalls,
        warns,
        extra
      }));
    }
  };
}

async function runBoth(opts, scenario) {
  const orig = createEnv(ORIG_SRC, typeof opts === 'function' ? opts() : opts);
  const built = createEnv(BUILT_SRC, typeof opts === 'function' ? opts() : opts);
  const origExtra = await scenario(orig);
  const builtExtra = await scenario(built);
  assert.deepStrictEqual(built.snapshot(builtExtra), orig.snapshot(origExtra));
  return { orig, built, builtExtra };
}

test('parity: the language list, codes and names in order', () => {
  const lists = [ORIG_SRC, BUILT_SRC].map(src => {
    const sandbox = vm.createContext({ window: {} });
    vm.runInContext(src, sandbox, { filename: 'i18n.js' });
    return JSON.parse(vm.runInContext('JSON.stringify(FVP_LANGUAGES)', sandbox));
  });
  assert.equal(lists[0].length, 7);
  assert.deepEqual(lists[1], lists[0]);
});

test('parity: savedLanguage across storage, navigator, invalid codes, missing navigator, and throwing storage', async () => {
  const cases = [
    { storage: { fvpLanguage: 'ja' }, navigator: { language: 'fr-FR' } },
    { storage: { fvpLanguage: 'invalid' }, navigator: { language: 'DE-AT' } },
    { storage: {}, navigator: { language: 'zh-Hans' } },
    { storage: {}, navigator: { language: 'pt-BR' } },
    { storage: {}, navigator: { language: 'ko-KR' } },
    { storage: {}, navigator: {} },
    { storage: {}, navigator: undefined },
    { storageGetThrows: true, navigator: { language: 'es-MX' } }
  ];

  for (const c of cases) {
    await runBoth(c, async env => ({ saved: env.FvpI18n.savedLanguage() }));
  }
});

test('parity: loading, switching, caching, preloaded FVP_STRINGS, tr() placeholders, and lookup()', async () => {
  await runBoth({ preloadedLangs: ['fr'] }, async env => {
    const { i18n } = env;
    // fr is already in FVP_STRINGS -> no loadScript call!
    const rFr = await i18n.use('fr');
    const trFr = i18n.tr('Added by {name}', { name: 'Bob' });
    const lookFr = i18n.lookup('Add');
    const lookMiss = i18n.lookup('Not a panel string');
    const lookProto = i18n.lookup('toString');

    // Switch to de -> loads public/i18n/de.js once
    const rDe = await i18n.use('de');
    const trDeVars = [
      i18n.tr('Adding {count} videos...', { count: 0 }),
      i18n.tr('Adding {count} videos...', { count: '' }),
      i18n.tr('Adding {count} videos...', { count: null }),
      i18n.tr('Adding {count} videos...', { other: 5 }),
      i18n.tr('Untranslated {a} {b} {a}', { a: 'X', b: 2 })
    ];

    // Switch to unknown code -> coerces to 'en'
    const rUnknown = await i18n.use('xx');
    const trEn = i18n.tr('Add');

    // Switch back to de -> served from this.loaded cache (no second loadScript call!)
    const rDeCached = await i18n.use('de');

    // Test empty-string entry in dict: falls back to English in tr(), null in lookup()
    i18n.dict['EmptyKey'] = '';
    const emptyTr = i18n.tr('EmptyKey');
    const emptyLook = i18n.lookup('EmptyKey');

    return { rFr, trFr, lookFr, lookMiss, lookProto, rDe, trDeVars, rUnknown, trEn, rDeCached, emptyTr, emptyLook };
  });
});

test('parity: failed language loads, concurrent switch race, cancel(), and throwing localStorage.setItem', async () => {
  // 1) loadScript rejects and leaves FVP_STRINGS[code] missing -> warns, throws, keeps current lang
  await runBoth({
    onLoadScript: () => Promise.reject(new Error('network fail'))
  }, async env => {
    let err = '';
    try { await env.i18n.use('ja'); } catch (e) { err = e.message; }
    return { err };
  });

  // 2) loadScript resolves but puts a non-object in FVP_STRINGS[code] -> throws
  await runBoth({
    onLoadScript(name, sb) {
      vm.runInContext('FVP_STRINGS["pt"] = "bad";', sb);
      return Promise.resolve();
    }
  }, async env => {
    let err = '';
    try { await env.i18n.use('pt'); } catch (e) { err = e.message; }
    return { err };
  });

  // 3) Concurrent race: slow 'de' started first, then fast 'es' wins; slow 'de' finishes and returns null while still caching!
  await runBoth({
    onLoadScript(name, sb, defs, realLangs) {
      const code = name.replace(/^i18n\//, '');
      if (code === 'de') {
        return new Promise(resolve => {
          defs.de = () => {
            vm.runInContext(realLangs.de, sb);
            resolve(true);
          };
        });
      }
      vm.runInContext(realLangs[code], sb);
      return Promise.resolve(true);
    }
  }, async env => {
    const pDe = env.i18n.use('de');
    const rEs = await env.i18n.use('es');
    env.deferreds.de();
    const rDe = await pDe;
    // Switching to de now should be instant from cache (no second loadScript('i18n/de'))
    const rDeLater = await env.i18n.use('de');
    return { rEs, rDe, rDeLater };
  });

  // 4) cancel() makes in-flight use('ja') return null while still caching
  await runBoth({
    storageSetThrows: true,
    onLoadScript(name, sb, defs, realLangs) {
      const code = name.replace(/^i18n\//, '');
      return new Promise(resolve => {
        defs[code] = () => {
          vm.runInContext(realLangs[code], sb);
          resolve(true);
        };
      });
    }
  }, async env => {
    const pJa = env.i18n.use('ja');
    env.i18n.cancel();
    env.deferreds.ja();
    const rJa = await pJa;
    // Now switching to ja uses cache and succeeds even though localStorage.setItem throws
    const rJa2 = await env.i18n.use('ja');
    return { rJa, rJa2 };
  });
});
