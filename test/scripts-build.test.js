'use strict';
// Build verification, export parity, self-build safety, and side-by-side repository
// build parity tests for scripts/build.js against test/fixtures/scripts/build.orig.txt.

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadCjsModule, describeExports } = require('./server-harness.js');

const ROOT = path.resolve(__dirname, '..');
const ORIG_BUILD_PATH = path.join(ROOT, 'test', 'fixtures', 'scripts', 'build.orig.txt');
const BUILT_BUILD_PATH = process.env.FVP_TEST_BUILD_JS || path.join(ROOT, 'scripts', 'build.js');
const buildMod = require(BUILT_BUILD_PATH);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function readTree(baseDir) {
  const out = {};
  const files = walk(baseDir).sort();
  for (const full of files) {
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    out[rel] = fs.readFileSync(full);
  }
  return out;
}

function stripShebang(src) {
  return src.replace(/^#![^\n]*\n/, '');
}

function runNode(args, cwd) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.DATABASE_URL;
    delete env.NEW_DATABASE_URL;
    const child = spawn(process.execPath, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const outChunks = [];
    const errChunks = [];
    child.stdout.on('data', c => outChunks.push(c));
    child.stderr.on('data', c => errChunks.push(c));

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Timed out running node ${args.join(' ')}`));
    }, 30000);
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

// Copies only the files needed for building (never .git, .env*, or owner files) and
// symlinks node_modules so builds run fast in isolation.
function makeTempRepo(buildScriptSource, { emptyOutputs = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-build-test-'));
  fs.cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(dir, 'package.json'));
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'dir');

  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts', 'build.js'), buildScriptSource, 'utf8');
  fs.copyFileSync(
    path.join(ROOT, 'scripts', 'translate-i18n.js'),
    path.join(dir, 'scripts', 'translate-i18n.js')
  );

  if (emptyOutputs) {
    fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'server'), { recursive: true });
  } else {
    fs.cpSync(path.join(ROOT, 'public'), path.join(dir, 'public'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'server'), path.join(dir, 'server'), { recursive: true });
  }
  return dir;
}

test('every src/scripts/**/*.ts source is in SCRIPT_TARGETS (with build last) and matches its fresh build', async () => {
  const srcRoot = path.join(ROOT, 'src', 'scripts');
  const tsFiles = walk(srcRoot)
    .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    .map(f => path.relative(srcRoot, f).replace(/\\/g, '/').replace(/\.ts$/, ''))
    .sort();

  const targetNames = buildMod.SCRIPT_TARGETS.map(t => t.name);
  assert.deepStrictEqual([...targetNames].sort(), tsFiles, 'SCRIPT_TARGETS must cover every src/scripts/**/*.ts file');
  assert.strictEqual(targetNames[targetNames.length - 1], 'build', 'build must be the last entry in SCRIPT_TARGETS');

  for (const target of buildMod.SCRIPT_TARGETS) {
    const fresh = await buildMod.buildServerTarget(target, { write: false });
    const committedPath = target.name === 'build' ? BUILT_BUILD_PATH : path.join(ROOT, target.outFile);
    const committed = fs.readFileSync(committedPath, 'utf8');
    if (!process.env.FVP_TEST_BUILD_JS || target.name !== 'build') {
      assert.strictEqual(committed, fresh, `${target.outFile} is out of date; run \`npm run build\``);
    }
    const lines = committed.split('\n');
    assert.strictEqual(lines[0], '#!/usr/bin/env node', `${target.outFile} line 1 must be shebang`);
    assert.strictEqual(
      lines[1],
      `// Generated from ${target.entry} by \`npm run build\`. Do not edit directly.`,
      `${target.outFile} line 2 must be generated banner`
    );
    assert.match(committed, /^#!\/usr\/bin\/env node\n\/\/[^\n]*\n\n['"]use strict['"];/);
    assert.ok(!committed.includes('__esModule'), `${target.outFile} must not emit __esModule`);
  }
});

test('src/scripts/**/*.ts sources contain no @ts-nocheck, @ts-ignore, any, or as unknown as', () => {
  const srcRoot = path.join(ROOT, 'src', 'scripts');
  const tsFiles = walk(srcRoot).filter(f => f.endsWith('.ts'));
  assert.ok(tsFiles.length >= 2);

  for (const file of tsFiles) {
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!/@ts-nocheck/.test(raw), `${file}: @ts-nocheck is forbidden`);
    assert.ok(!/@ts-ignore/.test(raw), `${file}: @ts-ignore is forbidden`);
    assert.ok(!/@ts-expect-error/.test(raw), `${file}: @ts-expect-error is forbidden`);

    const codeOnly = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
    assert.ok(!/\bas\s+unknown\s+as\b/.test(codeOnly), `${file}: as unknown as is forbidden`);
    assert.ok(!/(?::\s*any\b|<any\b|\bas\s+any\b|\bany\[\])/.test(codeOnly), `${file}: any type is forbidden`);
  }
});

test('parity: exports, require order, strict mode, and requiring scripts/build.js does not build anything', () => {
  const origSrc = fs.readFileSync(ORIG_BUILD_PATH, 'utf8');
  const builtSrc = fs.readFileSync(BUILT_BUILD_PATH, 'utf8');
  const virtualFilename = path.join(ROOT, 'scripts', 'build.js');

  let sideEffects = 0;
  const spyMocks = {
    'node:fs': {
      ...fs,
      writeFileSync() { sideEffects++; throw new Error('writeFileSync must not run on require'); },
      readFileSync() { sideEffects++; throw new Error('readFileSync must not run on require'); }
    },
    esbuild: {
      build() { sideEffects++; throw new Error('esbuild.build must not run on require'); },
      transform() { sideEffects++; throw new Error('esbuild.transform must not run on require'); }
    }
  };

  const origMod = loadCjsModule(stripShebang(origSrc), { filename: virtualFilename, mocks: spyMocks });
  const builtMod = loadCjsModule(stripShebang(builtSrc), { filename: virtualFilename, mocks: spyMocks });
  assert.strictEqual(sideEffects, 0, 'requiring scripts/build.js must not perform any build or file I/O');

  assert.deepStrictEqual(builtMod.required, origMod.required, 'require() order/specifiers mismatch');
  assert.ok(!Object.prototype.hasOwnProperty.call(builtMod.exports, '__esModule'));
  assert.ok(!Object.prototype.hasOwnProperty.call(builtMod.exports, 'default'));

  const origKeys = Object.keys(origMod.exports);
  const builtKeys = Object.keys(builtMod.exports);
  assert.deepStrictEqual(
    builtKeys.slice(0, origKeys.length),
    origKeys,
    'existing export names and order must be preserved'
  );

  const origDesc = describeExports(origMod.exports);
  const builtDesc = describeExports(builtMod.exports);
  for (const key of origKeys) {
    assert.deepStrictEqual(builtDesc.props[key], origDesc.props[key], `export shape mismatch for ${key}`);
  }

  assert.deepStrictEqual(builtMod.exports.TARGETS, origMod.exports.TARGETS, 'TARGETS mismatch');
  assert.deepStrictEqual(builtMod.exports.SERVER_TARGETS, origMod.exports.SERVER_TARGETS, 'SERVER_TARGETS mismatch');
  assert.deepStrictEqual(
    builtMod.exports.serverTarget('foo/bar'),
    origMod.exports.serverTarget('foo/bar'),
    'serverTarget() mismatch'
  );
  assert.deepStrictEqual(
    builtMod.exports.scriptTarget('example'),
    { name: 'example', entry: 'src/scripts/example.ts', outFile: 'scripts/example.js' }
  );

  // Confirm strict mode is active in the built module.
  const strictProbe = loadCjsModule(`${stripShebang(builtSrc)}\nmodule.exports.__isStrict = (function () { return this === undefined; })();`, {
    filename: virtualFilename,
    mocks: spyMocks
  });
  assert.strictEqual(strictProbe.exports.__isStrict, true, 'strict mode must be active');
});

test('parity: original and new build.js write byte-for-byte identical public/ and server/, idempotent twice, and work from another cwd', async () => {
  const origSrc = fs.readFileSync(ORIG_BUILD_PATH, 'utf8');
  const builtSrc = fs.readFileSync(BUILT_BUILD_PATH, 'utf8');
  const origRepo = makeTempRepo(origSrc);
  const builtRepo = makeTempRepo(builtSrc);

  try {
    const [origRun, builtRun1] = await Promise.all([
      runNode([path.join(origRepo, 'scripts', 'build.js')], origRepo),
      runNode([path.join(builtRepo, 'scripts', 'build.js')], builtRepo)
    ]);

    assert.strictEqual(origRun.code, 0, `orig build failed: ${origRun.stderr}`);
    assert.strictEqual(builtRun1.code, 0, `built build failed: ${builtRun1.stderr}`);
    assert.strictEqual(builtRun1.stdout, origRun.stdout, 'stdout mismatch');
    assert.strictEqual(builtRun1.stderr, origRun.stderr, 'stderr mismatch');

    // Compare every written file in public/ and server/ byte-for-byte.
    for (const sub of ['public', 'server']) {
      const origTree = readTree(path.join(origRepo, sub));
      const builtTree = readTree(path.join(builtRepo, sub));
      assert.deepStrictEqual(Object.keys(builtTree), Object.keys(origTree), `${sub}/ file list mismatch`);
      assert.ok(Object.keys(builtTree).length > 0, `${sub}/ must have built files`);
      for (const rel of Object.keys(origTree)) {
        assert.strictEqual(
          Buffer.compare(builtTree[rel], origTree[rel]),
          0,
          `byte mismatch in ${sub}/${rel}`
        );
      }
    }

    // Snapshot after first build, then build a second time using the self-built scripts/build.js.
    const snap1 = {
      public: readTree(path.join(builtRepo, 'public')),
      server: readTree(path.join(builtRepo, 'server')),
      scripts: readTree(path.join(builtRepo, 'scripts'))
    };
    const builtRun2 = await runNode([path.join(builtRepo, 'scripts', 'build.js')], builtRepo);
    assert.strictEqual(builtRun2.code, 0, `second build failed: ${builtRun2.stderr}`);
    assert.strictEqual(builtRun2.stdout, '');
    assert.strictEqual(builtRun2.stderr, '');

    for (const sub of ['public', 'server', 'scripts']) {
      const snap2 = readTree(path.join(builtRepo, sub));
      assert.deepStrictEqual(Object.keys(snap2), Object.keys(snap1[sub]), `second build ${sub}/ file list mismatch`);
      for (const rel of Object.keys(snap1[sub])) {
        assert.strictEqual(
          Buffer.compare(snap2[rel], snap1[sub][rel]),
          0,
          `building twice changed ${sub}/${rel}`
        );
      }
    }

    // Run `node <builtRepo>/scripts/build.js` from an unrelated directory (os.tmpdir()).
    fs.rmSync(path.join(builtRepo, 'public'), { recursive: true, force: true });
    fs.rmSync(path.join(builtRepo, 'server'), { recursive: true, force: true });
    fs.mkdirSync(path.join(builtRepo, 'public'), { recursive: true });
    fs.mkdirSync(path.join(builtRepo, 'server'), { recursive: true });
    fs.writeFileSync(path.join(builtRepo, 'scripts', 'translate-i18n.js'), '// stale', 'utf8');

    const otherCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-other-cwd-'));
    try {
      const otherRun = await runNode([path.join(builtRepo, 'scripts', 'build.js')], otherCwd);
      assert.strictEqual(otherRun.code, 0, `build from another cwd failed: ${otherRun.stderr}`);
      assert.deepStrictEqual(fs.readdirSync(otherCwd), [], 'build must not write files into foreign cwd');

      for (const sub of ['public', 'server', 'scripts']) {
        const tree = readTree(path.join(builtRepo, sub));
        assert.deepStrictEqual(Object.keys(tree), Object.keys(snap1[sub]));
        for (const rel of Object.keys(snap1[sub])) {
          assert.strictEqual(
            Buffer.compare(tree[rel], snap1[sub][rel]),
            0,
            `other-cwd build differed in ${sub}/${rel}`
          );
        }
      }
    } finally {
      fs.rmSync(otherCwd, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(origRepo, { recursive: true, force: true });
    fs.rmSync(builtRepo, { recursive: true, force: true });
  }
});

test('parity: buildAll with and without write, exact key order, and compile/write ordering', async () => {
  const origSrc = fs.readFileSync(ORIG_BUILD_PATH, 'utf8');
  const builtSrc = fs.readFileSync(BUILT_BUILD_PATH, 'utf8');
  const origRepo = makeTempRepo(origSrc);
  const builtRepo = makeTempRepo(builtSrc);

  try {
    const sentinel = '// SENTINEL_DO_NOT_OVERWRITE\n';
    fs.writeFileSync(path.join(builtRepo, 'public', 'playlist-panel.js'), sentinel, 'utf8');
    fs.writeFileSync(path.join(builtRepo, 'server', 'app.js'), sentinel, 'utf8');
    fs.writeFileSync(path.join(builtRepo, 'scripts', 'translate-i18n.js'), sentinel, 'utf8');

    const origLoaded = loadCjsModule(stripShebang(origSrc), {
      filename: path.join(origRepo, 'scripts', 'build.js')
    }).exports;
    const events = [];
    const realEsbuild = require('esbuild');
    const builtLoaded = loadCjsModule(stripShebang(builtSrc), {
      filename: path.join(builtRepo, 'scripts', 'build.js'),
      mocks: {
        'node:fs': {
          ...fs,
          writeFileSync(filePath, data, enc) {
            events.push(['write', path.relative(builtRepo, filePath).replace(/\\/g, '/')]);
            return fs.writeFileSync(filePath, data, enc);
          }
        },
        esbuild: {
          ...realEsbuild,
          build(opts) {
            events.push(['build', path.relative(builtRepo, opts.entryPoints[0]).replace(/\\/g, '/')]);
            return realEsbuild.build(opts);
          },
          transform(source, opts) {
            events.push(['transform', opts.sourcefile]);
            return realEsbuild.transform(source, opts);
          }
        }
      }
    }).exports;

    // 1. buildAll() without write must not write anything and must match original keys/values.
    const [origOut, builtOut] = await Promise.all([
      origLoaded.buildAll(),
      builtLoaded.buildAll({ write: false })
    ]);
    assert.strictEqual(fs.readFileSync(path.join(builtRepo, 'public', 'playlist-panel.js'), 'utf8'), sentinel);
    assert.strictEqual(fs.readFileSync(path.join(builtRepo, 'server', 'app.js'), 'utf8'), sentinel);
    assert.strictEqual(fs.readFileSync(path.join(builtRepo, 'scripts', 'translate-i18n.js'), 'utf8'), sentinel);
    assert.strictEqual(events.filter(e => e[0] === 'write').length, 0, 'write: false must not call writeFileSync');

    const origKeys = Object.keys(origOut);
    const builtKeys = Object.keys(builtOut);
    assert.deepStrictEqual(
      builtKeys,
      [...origKeys, 'scripts/translate-i18n', 'scripts/build'],
      'buildAll() keys must keep original order and append scripts/ targets with build last'
    );
    for (const k of origKeys) {
      assert.strictEqual(builtOut[k], origOut[k], `buildAll() output mismatch for ${k}`);
    }

    // 2. buildAll({ write: true }) must compile ALL targets before the FIRST write,
    // compile scripts last, and write scripts/build.js VERY LAST.
    events.length = 0;
    const writtenOut = await builtLoaded.buildAll({ write: true });
    assert.deepStrictEqual(Object.keys(writtenOut), builtKeys);

    const compileEvents = events.filter(e => e[0] !== 'write');
    const writeEvents = events.filter(e => e[0] === 'write');
    const firstWriteIdx = events.findIndex(e => e[0] === 'write');
    const lastCompileIdx = events.map(e => e[0] !== 'write').lastIndexOf(true);
    assert.ok(firstWriteIdx > lastCompileIdx, 'all compiles must finish before any file is written');
    assert.strictEqual(
      compileEvents[compileEvents.length - 2][1],
      'src/scripts/translate-i18n.ts',
      'translate-i18n.ts must compile before build.ts'
    );
    assert.strictEqual(
      compileEvents[compileEvents.length - 1][1],
      'src/scripts/build.ts',
      'src/scripts/build.ts must compile last'
    );
    assert.strictEqual(
      writeEvents[writeEvents.length - 1][1],
      'scripts/build.js',
      'scripts/build.js must be written last of all'
    );
    assert.strictEqual(
      fs.readFileSync(path.join(builtRepo, 'public', 'playlist-panel.js'), 'utf8'),
      writtenOut['playlist-panel']
    );
    assert.strictEqual(
      fs.readFileSync(path.join(builtRepo, 'scripts', 'build.js'), 'utf8'),
      writtenOut['scripts/build']
    );

    // 3. buildAllServer and buildAllScripts respect write: false / write: true and write scripts/build.js last.
    events.length = 0;
    const [origSrv, builtSrv] = await Promise.all([
      origLoaded.buildAllServer({ write: false }),
      builtLoaded.buildAllServer({ write: false })
    ]);
    assert.deepStrictEqual(builtSrv, origSrv, 'buildAllServer() mismatch');
    assert.strictEqual(events.filter(e => e[0] === 'write').length, 0, 'buildAllServer({ write: false }) must not write');

    events.length = 0;
    const builtScriptsNoWrite = await builtLoaded.buildAllScripts({ write: false });
    assert.deepStrictEqual(Object.keys(builtScriptsNoWrite), ['translate-i18n', 'build']);
    assert.strictEqual(events.filter(e => e[0] === 'write').length, 0, 'buildAllScripts({ write: false }) must not write');

    events.length = 0;
    await builtLoaded.buildAllScripts({ write: true });
    const scriptWrites = events.filter(e => e[0] === 'write').map(e => e[1]);
    assert.deepStrictEqual(scriptWrites, ['scripts/translate-i18n.js', 'scripts/build.js']);
  } finally {
    fs.rmSync(origRepo, { recursive: true, force: true });
    fs.rmSync(builtRepo, { recursive: true, force: true });
  }
});

test('failing compile or CommonJS check exits 1 BEFORE overwriting any file (including scripts/build.js)', async () => {
  const builtSrc = fs.readFileSync(BUILT_BUILD_PATH, 'utf8');
  const scenarios = [
    {
      label: 'syntax error in src/scripts/build.ts',
      file: 'src/scripts/build.ts',
      badSource: '#!/usr/bin/env node\n"use strict";\nconst broken = (\n'
    },
    {
      label: 'top-level ESM export in shebang script src/scripts/build.ts (caught by vm.Script)',
      file: 'src/scripts/build.ts',
      badSource: '#!/usr/bin/env node\n"use strict";\nexport const notCommonJs = 1;\n'
    },
    {
      label: 'syntax error in src/server/app.ts',
      file: 'src/server/app.ts',
      badSource: 'const broken = (\n'
    },
    {
      label: 'syntax error in src/helpers/fit-screen.ts',
      file: 'src/helpers/fit-screen.ts',
      badSource: 'function broken( {\n'
    }
  ];

  for (const sc of scenarios) {
    const repo = makeTempRepo(builtSrc);
    try {
      const sentinelPublic = '// SENTINEL_PUBLIC\n';
      const sentinelServer = '// SENTINEL_SERVER\n';
      const sentinelTranslate = '// SENTINEL_TRANSLATE\n';
      fs.writeFileSync(path.join(repo, 'public', 'playlist-panel.js'), sentinelPublic, 'utf8');
      fs.writeFileSync(path.join(repo, 'server', 'app.js'), sentinelServer, 'utf8');
      fs.writeFileSync(path.join(repo, 'scripts', 'translate-i18n.js'), sentinelTranslate, 'utf8');
      const originalBuildBytes = fs.readFileSync(path.join(repo, 'scripts', 'build.js'));

      fs.writeFileSync(path.join(repo, sc.file), sc.badSource, 'utf8');
      const res = await runNode([path.join(repo, 'scripts', 'build.js')], repo);

      assert.strictEqual(res.code, 1, `${sc.label}: expected exit code 1`);
      assert.ok(res.stderr.length > 0, `${sc.label}: expected error message on stderr`);
      assert.strictEqual(
        fs.readFileSync(path.join(repo, 'public', 'playlist-panel.js'), 'utf8'),
        sentinelPublic,
        `${sc.label}: public/playlist-panel.js must not be overwritten`
      );
      assert.strictEqual(
        fs.readFileSync(path.join(repo, 'server', 'app.js'), 'utf8'),
        sentinelServer,
        `${sc.label}: server/app.js must not be overwritten`
      );
      assert.strictEqual(
        fs.readFileSync(path.join(repo, 'scripts', 'translate-i18n.js'), 'utf8'),
        sentinelTranslate,
        `${sc.label}: scripts/translate-i18n.js must not be overwritten`
      );
      assert.strictEqual(
        Buffer.compare(fs.readFileSync(path.join(repo, 'scripts', 'build.js')), originalBuildBytes),
        0,
        `${sc.label}: scripts/build.js must not be overwritten`
      );
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }
});
