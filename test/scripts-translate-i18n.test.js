'use strict';
// Build verification and side-by-side CLI parity tests for scripts/translate-i18n.js
// against the original fixture test/fixtures/scripts/translate-i18n.orig.txt.
// Every run that writes files executes in isolated temporary directories and uses
// a local 127.0.0.1 fake LibreTranslate server or a fake docker binary on PATH.

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');
const { SCRIPT_TARGETS, buildServerTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');
const ORIG_PATH = path.join(ROOT, 'test', 'fixtures', 'scripts', 'translate-i18n.orig.txt');
const BUILT_PATH = process.env.FVP_TEST_TRANSLATE_I18N || path.join(ROOT, 'scripts', 'translate-i18n.js');

function startFakeServer(handler) {
  return new Promise((resolve, reject) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try { parsed = JSON.parse(rawBody); } catch (_) {}
        const rec = {
          method: req.method,
          url: req.url,
          contentType: req.headers['content-type'] || '',
          body: parsed,
          rawBody
        };
        requests.push(rec);
        res.setHeader('Connection', 'close');
        handler(rec, res, requests.length - 1);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        port: addr.port,
        url: `http://127.0.0.1:${addr.port}`,
        requests,
        reset() { requests.length = 0; },
        close() {
          return new Promise(done => {
            if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
            server.close(() => done());
          });
        }
      });
    });
  });
}

function getClosedPort() {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function runScript(scriptPath, argv, envOverrides, cwd) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.DATABASE_URL;
    delete env.NEW_DATABASE_URL;
    delete env.LIBRETRANSLATE_URL;
    delete env.LIBRETRANSLATE_KEY;
    delete env.LIBRETRANSLATE_DOCKER;
    for (const [k, v] of Object.entries(envOverrides || {})) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }

    const child = spawn(process.execPath, [scriptPath, ...argv], {
      cwd: cwd || path.dirname(scriptPath),
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const outChunks = [];
    const errChunks = [];
    child.stdout.on('data', c => outChunks.push(c));
    child.stderr.on('data', c => errChunks.push(c));

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Timed out running ${scriptPath} ${argv.join(' ')}`));
    }, 15000);
    timer.unref();

    child.on('error', err => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        code,
        signal,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8')
      });
    });
  });
}

function readI18nTree(rootDir) {
  const dir = path.join(rootDir, 'public', 'i18n');
  if (!fs.existsSync(dir)) return {};
  const out = {};
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isFile()) {
      out[name] = fs.readFileSync(full);
    }
  }
  return out;
}

function makeTempProject(scriptSource, setupFn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-i18n-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  const scriptPath = path.join(dir, 'scripts', 'translate-i18n.js');
  fs.writeFileSync(scriptPath, scriptSource, 'utf8');
  if (setupFn) setupFn(dir);
  return { dir, scriptPath };
}

function writePanel(dir, src) {
  fs.writeFileSync(path.join(dir, 'public', 'playlist-panel.js'), src, 'utf8');
}

function writeFixes(dir, content) {
  const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
  fs.writeFileSync(path.join(dir, 'scripts', 'i18n-fixes.json'), text, 'utf8');
}

function writeLangFile(dir, code, dict) {
  const i18nDir = path.join(dir, 'public', 'i18n');
  fs.mkdirSync(i18nDir, { recursive: true });
  if (typeof dict === 'string') {
    fs.writeFileSync(path.join(i18nDir, `${code}.js`), dict, 'utf8');
    return;
  }
  const src = `// The playlist panel in ${code}: English -> translation. Made by scripts/translate-i18n.js with\n`
    + `// LibreTranslate (machine translation); corrections by hand are kept when it runs again.\n`
    + `var FVP_STRINGS = typeof FVP_STRINGS === 'undefined' ? {} : FVP_STRINGS;\n`
    + `FVP_STRINGS[${JSON.stringify(code)}] = ${JSON.stringify(dict, null, 2)};\n`;
  fs.writeFileSync(path.join(i18nDir, `${code}.js`), src, 'utf8');
}

function normalizeText(text, rootDir) {
  return text.split(rootDir).join('<TMP>');
}

async function compareSideBySide({ setup, argv = [], env = {}, server = null, check }) {
  const origSrc = readSource(ORIG_PATH);
  const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const origProj = makeTempProject(origSrc, setup);
  const builtProj = makeTempProject(builtSrc, setup);
  try {
    if (server) server.reset();
    const origRes = await runScript(origProj.scriptPath, argv, env, origProj.dir);
    const origReqs = server ? server.requests.map(r => ({ ...r })) : [];

    if (server) server.reset();
    const builtRes = await runScript(builtProj.scriptPath, argv, env, builtProj.dir);
    const builtReqs = server ? server.requests.map(r => ({ ...r })) : [];

    const origFiles = readI18nTree(origProj.dir);
    const builtFiles = readI18nTree(builtProj.dir);

    assert.strictEqual(builtRes.signal, origRes.signal, 'signal mismatch');
    assert.strictEqual(builtRes.code, origRes.code, 'exit code mismatch');
    assert.strictEqual(
      normalizeText(builtRes.stdout, builtProj.dir),
      normalizeText(origRes.stdout, origProj.dir),
      'stdout mismatch'
    );
    assert.strictEqual(
      normalizeText(builtRes.stderr, builtProj.dir),
      normalizeText(origRes.stderr, origProj.dir),
      'stderr mismatch'
    );
    assert.deepStrictEqual(builtReqs, origReqs, 'HTTP requests mismatch');
    assert.deepStrictEqual(Object.keys(builtFiles), Object.keys(origFiles), 'written file list mismatch');
    for (const name of Object.keys(origFiles)) {
      assert.strictEqual(
        Buffer.compare(builtFiles[name], origFiles[name]),
        0,
        `byte mismatch in public/i18n/${name}`
      );
    }
    if (check) {
      check({
        res: builtRes,
        reqs: builtReqs,
        files: Object.fromEntries(Object.entries(builtFiles).map(([k, v]) => [k, v.toString('utf8')]))
      });
    }
  } finally {
    fs.rmSync(origProj.dir, { recursive: true, force: true });
    fs.rmSync(builtProj.dir, { recursive: true, force: true });
  }
}

test('committed scripts/translate-i18n.js matches fresh build, keeps shebang first, strict mode, and lazy child_process', async () => {
  const target = SCRIPT_TARGETS.find(t => t.name === 'translate-i18n');
  assert.ok(target, 'translate-i18n target must be listed in SCRIPT_TARGETS');
  const fresh = await buildServerTarget(target, { write: false });
  const committed = fs.readFileSync(path.join(ROOT, 'scripts', 'translate-i18n.js'), 'utf8');
  assert.strictEqual(committed, fresh, 'scripts/translate-i18n.js is out of date; run `npm run build`');

  const lines = committed.split('\n');
  assert.strictEqual(lines[0], '#!/usr/bin/env node', 'line 1 must be the node shebang');
  assert.strictEqual(
    lines[1],
    '// Generated from src/scripts/translate-i18n.ts by `npm run build`. Do not edit directly.',
    'line 2 must be the generated header'
  );
  assert.match(committed, /^#!\/usr\/bin\/env node\n\/\/[^\n]*\n\n['"]use strict['"];/);
  assert.ok(!committed.includes('__esModule'), 'must not emit __esModule');

  // Verify strict mode is active at runtime and child_process is NOT required at load time.
  const targetSrc = fs.readFileSync(BUILT_PATH, 'utf8');
  const required = [];
  const patched = targetSrc.replace(
    /main\(\)\.catch[\s\S]*$/,
    'module.exports = { isStrict: (function () { return this === undefined; })(), trKeys, literals, isWords, doubt, protect, restore };'
  );
  const sandbox = {
    require(id) { required.push(id); return require(id); },
    process: { argv: [], env: {} },
    console,
    __dirname: path.join(ROOT, 'scripts'),
    module: { exports: {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(patched, sandbox, { filename: 'translate-i18n.js' });
  assert.strictEqual(sandbox.module.exports.isStrict, true, 'strict mode must be active');
  assert.deepStrictEqual(required, ['fs', 'path'], 'top-level must only require fs and path, not child_process');
});

test('parity: --list and --check on real panel, i18n files, and fixes', async () => {
  const realPanel = fs.readFileSync(path.join(ROOT, 'public', 'playlist-panel.js'), 'utf8');
  const realFixes = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n-fixes.json'), 'utf8');
  const realI18nDir = path.join(ROOT, 'public', 'i18n');
  const realI18nFiles = fs.readdirSync(realI18nDir).filter(f => f.endsWith('.js'));

  const setupReal = dir => {
    writePanel(dir, realPanel);
    writeFixes(dir, realFixes);
    const out = path.join(dir, 'public', 'i18n');
    fs.mkdirSync(out, { recursive: true });
    for (const f of realI18nFiles) {
      fs.copyFileSync(path.join(realI18nDir, f), path.join(out, f));
    }
  };

  await compareSideBySide({
    setup: setupReal,
    argv: ['--list'],
    check({ res }) {
      assert.strictEqual(res.code, 0);
      assert.ok(res.stdout.trim().split('\n').length > 200);
    }
  });

  await compareSideBySide({
    setup: setupReal,
    argv: ['--check'],
    check({ res }) {
      assert.strictEqual(res.code, 0);
      assert.strictEqual(res.stderr, '');
    }
  });
});

test('parity: --list extraction edge cases (tr, comments, regexes, escapes, templates, KEEP, SKIP, unclosed comment)', async () => {
  const trickyPanel = [
    '// Comment with "Ignored Comment String"',
    '/* Block comment with "Ignored Block String" */',
    'const re1 = /"Not a string" [a/b] \\//g;',
    'function getRe() { return /"Also Not A String"/; }',
    'const div = a / b / "Real Divided String";',
    'const a = tr("trkeyonly {name}", { name: "secondargonly" });',
    'const b = tr(cond ? "firstbranch" : "secondbranch", "ignoredsecond");',
    'const c = tr(`templatekey\\nline`);',
    'const d = tr(`dynamic ${x} ignored`);',
    'const e = tr(helper("nestedonly") || "outeronly");',
    'const f = "+ Add Item";',
    'const g = `Plain template \\u0041\\u{42}\\t\\r\\nEnd`;',
    'const h = `Outer ${ok ? "Inside Interpolation" : "Other Branch"} tail`;',
    'const keep1 = "Fire-V-Player";',
    'const keep2 = "YouTube";',
    'const skip1 = "Adding the screen";',
    'const skip2 = "foo_bar";',
    'const skip3 = "text/plain";',
    'const skip4 = "camelCaseWord";',
    'const skip5 = "CONSTANT_NAME";',
    'const skip6 = "flex";',
    'const skip7 = "https://example.com/a b";',
    'const ok1 = "★ Save for Me";',
    'const ok2 = "Single";'
  ].join('\n');

  await compareSideBySide({
    setup: dir => writePanel(dir, trickyPanel),
    argv: ['--list'],
    check({ res }) {
      assert.strictEqual(res.code, 0);
      const list = res.stdout.trim().split('\n');
      assert.ok(list.includes('trkeyonly {name}'));
      assert.ok(list.includes('firstbranch'));
      assert.ok(list.includes('secondbranch'));
      assert.ok(list.includes('outeronly'));
      assert.ok(list.includes('Add Item'));
      assert.ok(list.includes('Inside Interpolation'));
      assert.ok(list.includes('Real Divided String'));
      assert.ok(list.includes('Save for Me'));
      assert.ok(list.includes('Single'));
      assert.ok(!list.includes('Ignored Comment String'));
      assert.ok(!list.includes('Ignored Block String'));
      assert.ok(!list.includes('secondargonly'));
      assert.ok(!list.includes('ignoredsecond'));
      assert.ok(!list.includes('nestedonly'));
      assert.ok(!list.includes('Fire-V-Player'));
      assert.ok(!list.includes('Adding the screen'));
    }
  });

  // Unclosed block comment must fail identically.
  await compareSideBySide({
    setup: dir => writePanel(dir, 'const x = "Hello world"; /* unclosed'),
    argv: ['--list'],
    check({ res }) {
      assert.strictEqual(res.code, 1);
      assert.match(res.stderr, /A \/\* comment at character \d+ is never closed\./);
    }
  });
});

test('parity: --check reports missing, unchanged, symbol changes, respects fixes and --lang', async () => {
  const panel = [
    'const a = "Missing phrase";',
    'const b = "Same phrase";',
    'const c = "Play ★ now";',
    'const d = "Fixed same phrase";',
    'const e = "Cancel";',
    'const f = "Good phrase";'
  ].join('\n');

  await compareSideBySide({
    setup: dir => {
      writePanel(dir, panel);
      writeFixes(dir, { ja: { 'Fixed same phrase': 'Fixed same phrase' } });
      writeLangFile(dir, 'ja', {
        'Same phrase': '  SAME PHRASE  ',
        'Play ★ now': '再生 ☆ 今',
        'Fixed same phrase': 'Fixed same phrase',
        Cancel: 'Cancel',
        'Good phrase': '良いフレーズ'
      });
    },
    argv: ['--check', '--lang', 'ja'],
    check({ res }) {
      assert.strictEqual(res.code, 0);
      assert.ok(res.stdout.includes('ja: "Missing phrase" has no translation'));
      assert.ok(res.stdout.includes('ja: "Same phrase" -> "  SAME PHRASE  " (came back unchanged)'));
      assert.ok(res.stdout.includes('ja: "Play ★ now" -> "再生 ☆ 今" (a symbol changed (★ -> ☆))'));
      assert.ok(!res.stdout.includes('Fixed same phrase'));
      assert.ok(!res.stdout.includes('Cancel'));
      assert.ok(!res.stdout.includes('Good phrase'));
    }
  });
});

test('parity: normal run with nothing to translate, --force, and --lang variants (one, several, missing, unknown)', async () => {
  const server = await startFakeServer((req, res) => {
    const { q, target } = req.body;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ translatedText: q.map(s => `[${target}] ${s}`) }));
  });
  try {
    const panel = 'const a = "Hello world"; const b = "Goodbye friend";';

    // Nothing to translate: drops obsolete string, keeps existing, makes 0 requests.
    await compareSideBySide({
      server,
      setup: dir => {
        writePanel(dir, panel);
        writeLangFile(dir, 'ja', {
          'Hello world': 'こんにちは世界',
          'Goodbye friend': 'さようなら友よ',
          'Obsolete entry': '古い項目'
        });
      },
      argv: ['--lang', 'ja'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.strictEqual(reqs.length, 0);
        assert.ok(res.stdout.includes('ja: 0 to translate, 2 kept.'));
        assert.ok(!files['ja.js'].includes('Obsolete entry'));
        assert.ok(files['ja.js'].includes('こんにちは世界'));
      }
    });

    // --force re-translates existing strings, but fixes still win.
    await compareSideBySide({
      server,
      setup: dir => {
        writePanel(dir, panel);
        writeFixes(dir, { ja: { 'Hello world': '手動の翻訳' } });
        writeLangFile(dir, 'ja', {
          'Hello world': '古い翻訳',
          'Goodbye friend': '古いさようなら'
        });
      },
      argv: ['--force', '--lang', 'ja'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.strictEqual(reqs.length, 1);
        assert.ok(res.stdout.includes('ja: 2 to translate, 0 kept.'));
        assert.ok(files['ja.js'].includes('"Hello world": "手動の翻訳"'));
        assert.ok(files['ja.js'].includes('"Goodbye friend": "[ja] Goodbye friend"'));
      }
    });

    // --lang with one language (zh -> zh-Hans mapping) and several languages (fr,de).
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'zh'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.strictEqual(reqs.length, 1);
        assert.strictEqual(reqs[0].body.target, 'zh-Hans');
        assert.ok(files['zh.js'].includes('FVP_STRINGS["zh"]'));
      }
    });

    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'fr,de'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.deepStrictEqual(reqs.map(r => r.body.target), ['fr', 'de']);
        assert.deepStrictEqual(Object.keys(files), ['de.js', 'fr.js']);
      }
    });

    // --lang with missing value falls back to all 6 default languages.
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.deepStrictEqual(reqs.map(r => r.body.target), ['ja', 'zh-Hans', 'fr', 'de', 'es', 'pt']);
        assert.deepStrictEqual(Object.keys(files), ['de.js', 'es.js', 'fr.js', 'ja.js', 'pt.js', 'zh.js']);
      }
    });

    // --lang with unknown language code passes it straight through.
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'eo'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.strictEqual(reqs.length, 1);
        assert.strictEqual(reqs[0].body.target, 'eo');
        assert.deepStrictEqual(Object.keys(files), ['eo.js']);
      }
    });
  } finally {
    await server.close();
  }
});

test('parity: {words} placeholders (right, spaced, reordered, lost, doubled, null), doubtful strings, fixes, and broken files', async () => {
  const server = await startFakeServer((req, res) => {
    const out = req.body.q.map(s => {
      if (s === 'Hello [0] welcome') return 'Bonjour [ 0 ] bienvenue';
      if (s === 'Swap [0] and [1]') return 'Echanger [1] et [0]';
      if (s === 'Lost [0] here') return 'Perdu ici';
      if (s === 'Doubled [0] here') return 'Double [0] et [0]';
      if (s === 'Null [0] reply') return null;
      if (s === 'Loading...') return 'Chargement...';
      if (s === 'Wait ...') return 'Attendre ...';
      if (s === 'Unchanged line') return 'unchanged line';
      if (s === 'Star ★ icon') return 'Etoile icone';
      if (s === 'Fixed doubtful') return 'Fixed doubtful';
      if (s === 'Multi line\nfixed doubtful') return 'Multi line\nfixed doubtful';
      return `TR:${s}`;
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ translatedText: out }));
  });
  try {
    const panel = [
      'tr("Hello {name} welcome")',
      'tr("Swap {first} and {second}")',
      'tr("Lost {name} here")',
      'tr("Doubled {name} here")',
      'tr("Null {name} reply")',
      'const a = "Loading...";',
      'const a2 = "Wait ...";',
      'const b = "Unchanged line";',
      'const c = "Star ★ icon";',
      'const d = "Fixed doubtful";',
      'tr("Multi line\\nfixed doubtful")'
    ].join('\n');

    await compareSideBySide({
      server,
      setup: dir => {
        writePanel(dir, panel);
        writeFixes(dir, {
          fr: {
            'Fixed doubtful': 'Ligne corrigee',
            'Multi line\nfixed doubtful': 'Multiligne corrigee',
            'Stale fix key': 'Ancienne correction',
            'Unchanged line': ''
          }
        });
      },
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, files }) {
        assert.strictEqual(res.code, 0);
        const fr = files['fr.js'];
        assert.ok(fr.includes('"Hello {name} welcome": "Bonjour {name} bienvenue"'));
        assert.ok(fr.includes('"Swap {first} and {second}": "Echanger {second} et {first}"'));
        assert.ok(!fr.includes('Lost {name} here'));
        assert.ok(!fr.includes('Doubled {name} here'));
        assert.ok(!fr.includes('Null {name} reply'));
        assert.ok(fr.includes('"Fixed doubtful": "Ligne corrigee"'));
        assert.ok(fr.includes('"Multi line\\nfixed doubtful": "Multiligne corrigee"'));
        assert.ok(res.stderr.includes('lost a {word} in "Lost {name} here"'));
        assert.ok(res.stderr.includes('lost a {word} in "Doubled {name} here"'));
        assert.ok(res.stderr.includes('lost a {word} in "Null {name} reply"'));
        assert.ok(res.stderr.includes('the fix for "Stale fix key" isn\'t a panel string any more'));
        assert.ok(res.stdout.includes('Loading...'));
        assert.ok(res.stdout.includes('fr: "Wait ..." -> "Attendre ..." (one word, translated with no context)'));
        assert.ok(res.stdout.includes('one word, translated with no context'));
        assert.ok(res.stdout.includes('came back unchanged'));
        assert.ok(res.stdout.includes('a symbol changed (★ -> none)'));
        // Fixed doubtful strings (including multiline) must be suppressed from the check list.
        assert.ok(!res.stdout.includes('fr: "Fixed doubtful"'));
        assert.ok(!res.stdout.includes('fr: "Multi line\nfixed doubtful"'));
      }
    });

    // Missing fixes file succeeds cleanly.
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, 'const a = "Plain greeting";'),
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res }) {
        assert.strictEqual(res.code, 0);
        assert.strictEqual(res.stderr, '');
      }
    });

    // Broken fixes file fails with exit code 1 (on --list, --check, and normal run).
    for (const argv of [['--list'], ['--check'], ['--lang', 'fr']]) {
      await compareSideBySide({
        server,
        setup: dir => {
          writePanel(dir, 'const a = "Plain greeting";');
          writeFixes(dir, '{ broken json');
        },
        argv,
        env: { LIBRETRANSLATE_URL: server.url },
        check({ res, reqs }) {
          assert.strictEqual(res.code, 1);
          assert.strictEqual(reqs.length, 0);
          assert.ok(res.stderr.length > 0);
        }
      });
    }

    // Broken language file warns and starts again (both normal run and --check).
    await compareSideBySide({
      server,
      setup: dir => {
        writePanel(dir, 'const a = "Plain greeting";');
        writeLangFile(dir, 'fr', 'var FVP_STRINGS = {};\nFVP_STRINGS["fr"] = { not valid json };\n');
      },
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, files }) {
        assert.strictEqual(res.code, 0);
        assert.ok(res.stderr.includes("fr.js isn't readable, starting again:"));
        assert.ok(files['fr.js'].includes('"Plain greeting": "TR:Plain greeting"'));
      }
    });

    await compareSideBySide({
      setup: dir => {
        writePanel(dir, 'const a = "Plain greeting";');
        writeLangFile(dir, 'fr', 'var FVP_STRINGS = {};\nFVP_STRINGS["fr"] = { not valid json };\n');
      },
      argv: ['--check', '--lang', 'fr'],
      check({ res }) {
        assert.strictEqual(res.code, 0);
        assert.ok(res.stderr.includes("fr.js isn't readable, starting again:"));
        assert.ok(res.stdout.includes('fr: "Plain greeting" has no translation'));
      }
    });
  } finally {
    await server.close();
  }
});

test('parity: multi-batch (>40 strings), LIBRETRANSLATE_URL trailing slash, and LIBRETRANSLATE_KEY', async () => {
  const server = await startFakeServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ translatedText: req.body.q.map(s => `ES:${s}`) }));
  });
  try {
    const lines = [];
    for (let i = 1; i <= 85; i++) {
      lines.push(`const s${i} = "Phrase number ${String(i).padStart(3, '0')}";`);
    }
    const bigPanel = lines.join('\n');

    // Without trailing slash, without API key.
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, bigPanel),
      argv: ['--lang', 'es'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, reqs, files }) {
        assert.strictEqual(res.code, 0);
        assert.deepStrictEqual(reqs.map(r => r.body.q.length), [40, 40, 5]);
        assert.ok(reqs.every(r => r.url === '/translate'));
        assert.ok(reqs.every(r => !('api_key' in r.body)));
        assert.ok(res.stdout.includes('  40/85\r'));
        assert.ok(res.stdout.includes('  80/85\r'));
        assert.ok(res.stdout.includes('  85/85\r'));
        assert.ok(files['es.js'].includes('"Phrase number 085": "ES:Phrase number 085"'));
      }
    });

    // With trailing slash and LIBRETRANSLATE_KEY.
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, 'const a = "Single test phrase";'),
      argv: ['--lang', 'es'],
      env: { LIBRETRANSLATE_URL: `${server.url}/`, LIBRETRANSLATE_KEY: 'secret-test-key' },
      check({ res, reqs }) {
        assert.strictEqual(res.code, 0);
        assert.strictEqual(reqs.length, 1);
        assert.strictEqual(reqs[0].url, '/translate');
        assert.strictEqual(reqs[0].body.api_key, 'secret-test-key');
      }
    });
  } finally {
    await server.close();
  }
});

test('parity: server error, broken JSON, single string instead of list, and unreachable server', async () => {
  let mode = 'http500';
  const server = await startFakeServer((_req, res) => {
    if (mode === 'http500') {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('backend exploded');
    } else if (mode === 'badjson') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{not json');
    } else if (mode === 'single') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ translatedText: 'Seule chaine' }));
    }
  });
  try {
    const panel = 'const a = "Only one phrase";';

    mode = 'http500';
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res }) {
        assert.strictEqual(res.code, 1);
        assert.ok(res.stderr.includes('LibreTranslate said 500: backend exploded'));
      }
    });

    mode = 'badjson';
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res }) {
        assert.strictEqual(res.code, 1);
        assert.ok(res.stderr.length > 0);
      }
    });

    mode = 'single';
    await compareSideBySide({
      server,
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: server.url },
      check({ res, files }) {
        assert.strictEqual(res.code, 0);
        assert.ok(files['fr.js'].includes('"Only one phrase": "Seule chaine"'));
      }
    });

    // Unreachable server (immediately closed localhost port).
    const closedPort = await getClosedPort();
    await compareSideBySide({
      setup: dir => writePanel(dir, panel),
      argv: ['--lang', 'fr'],
      env: { LIBRETRANSLATE_URL: `http://127.0.0.1:${closedPort}` },
      check({ res }) {
        assert.strictEqual(res.code, 1);
        assert.ok(res.stderr.length > 0);
      }
    });
  } finally {
    await server.close();
  }
});

test('parity: LIBRETRANSLATE_DOCKER with fake docker binary on PATH (list and single string replies)', async () => {
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-fake-docker-'));
  const logFile = path.join(binDir, 'calls.json');
  const helperJs = path.join(binDir, 'fake-docker.js');
  const dockerShim = path.join(binDir, 'docker');

  fs.writeFileSync(helperJs, [
    "'use strict';",
    "const fs = require('node:fs');",
    "const input = fs.readFileSync(0, 'utf8');",
    "const body = JSON.parse(input);",
    "const logPath = process.env.FVP_FAKE_DOCKER_LOG;",
    "const calls = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, 'utf8')) : [];",
    "calls.push({ argv: process.argv.slice(2), body });",
    "fs.writeFileSync(logPath, JSON.stringify(calls));",
    "if (process.env.FVP_FAKE_DOCKER_SINGLE === '1') {",
    "  process.stdout.write(JSON.stringify({ translatedText: 'DOCKER_ONE:' + body.q[0] }));",
    "} else {",
    "  process.stdout.write(JSON.stringify({ translatedText: body.q.map(s => 'DOCKER:' + body.target + ':' + s) }));",
    "}"
  ].join('\n'), 'utf8');
  fs.writeFileSync(dockerShim, `#!/bin/sh\nexec "${process.execPath}" "${helperJs}" "$@"\n`, { mode: 0o755 });

  try {
    const origSrc = readSource(ORIG_PATH);
    const builtSrc = fs.readFileSync(BUILT_PATH, 'utf8');

    for (const single of [false, true]) {
      const panel = single
        ? 'const a = "Docker single phrase";'
        : 'const a = "Docker first phrase"; const b = "Docker second {name}";';
      const origProj = makeTempProject(origSrc, dir => writePanel(dir, panel));
      const builtProj = makeTempProject(builtSrc, dir => writePanel(dir, panel));
      try {
        const origLog = path.join(binDir, `orig-${single}.json`);
        const builtLog = path.join(binDir, `built-${single}.json`);
        const baseEnv = {
          PATH: `${binDir}${path.delimiter}${process.env.PATH || ''}`,
          LIBRETRANSLATE_DOCKER: 'lt-test-container',
          LIBRETRANSLATE_KEY: 'docker-key-123',
          FVP_FAKE_DOCKER_SINGLE: single ? '1' : '0'
        };
        const origRes = await runScript(origProj.scriptPath, ['--lang', 'zh'], { ...baseEnv, FVP_FAKE_DOCKER_LOG: origLog }, origProj.dir);
        const builtRes = await runScript(builtProj.scriptPath, ['--lang', 'zh'], { ...baseEnv, FVP_FAKE_DOCKER_LOG: builtLog }, builtProj.dir);

        assert.strictEqual(builtRes.code, origRes.code);
        assert.strictEqual(builtRes.code, 0);
        assert.strictEqual(builtRes.stdout, origRes.stdout);
        assert.strictEqual(builtRes.stderr, origRes.stderr);

        const origCalls = JSON.parse(fs.readFileSync(origLog, 'utf8'));
        const builtCalls = JSON.parse(fs.readFileSync(builtLog, 'utf8'));
        assert.deepStrictEqual(builtCalls, origCalls, 'docker invocation args and stdin body mismatch');
        assert.strictEqual(builtCalls.length, 1);
        assert.strictEqual(builtCalls[0].argv[0], 'exec');
        assert.strictEqual(builtCalls[0].argv[1], '-i');
        assert.strictEqual(builtCalls[0].argv[2], 'lt-test-container');
        assert.strictEqual(builtCalls[0].argv[3], 'python3');
        assert.strictEqual(builtCalls[0].argv[4], '-c');
        assert.strictEqual(builtCalls[0].body.target, 'zh-Hans');
        assert.strictEqual(builtCalls[0].body.api_key, 'docker-key-123');

        const origFiles = readI18nTree(origProj.dir);
        const builtFiles = readI18nTree(builtProj.dir);
        assert.deepStrictEqual(Object.keys(builtFiles), ['zh.js']);
        assert.strictEqual(Buffer.compare(builtFiles['zh.js'], origFiles['zh.js']), 0);
      } finally {
        fs.rmSync(origProj.dir, { recursive: true, force: true });
        fs.rmSync(builtProj.dir, { recursive: true, force: true });
      }
    }
  } finally {
    fs.rmSync(binDir, { recursive: true, force: true });
  }
});
