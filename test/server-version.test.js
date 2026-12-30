'use strict';
// Build verification and side-by-side behavioral parity tests for server/version.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const REL = 'version';

test('committed server/version.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'version target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_VERSION_PATH');
  if (!process.env.FVP_TEST_VERSION_PATH) {
    assert.strictEqual(built, fresh, 'server/version.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/version.ts by `npm run build`.'));

  const fakeCp = {
    execFileSync: (bin, args) => Buffer.from(args[0] === 'log' ? '2026-12-28\n' : 'a29a67e\n')
  };
  const origMod = loadCjsModule(orig, { filename: virtualFilename, mocks: { child_process: fakeCp }, globals: { process: { env: {} } } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, mocks: { child_process: fakeCp }, globals: { process: { env: {} } } });
  assertExportParity(builtMod, origMod, 'server/version.js');
  assert.match(builtMod.exports, /^\d{4}-\d{2}-\d{2} \([0-9a-f]+\)$/);

  // Direct require() matches the original in both git checkouts and copies without a .git folder.
  const directPath = path.join(ROOT, 'server', 'version.js');
  delete require.cache[directPath];
  const required = require(directPath);
  const origDirect = loadCjsModule(orig, { filename: virtualFilename }).exports;
  assert.strictEqual(typeof required, 'string');
  assert.strictEqual(required, origDirect);
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    assert.match(required, /^\d{4}-\d{2}-\d{2} \([0-9a-f]+\)$/);
  }

  // Real git execution in a directory without .git falls back cleanly to RENDER_GIT_COMMIT or ''.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-version-nogit-'));
  try {
    const tmpServerFile = path.join(tmpDir, 'server', 'version.js');
    for (const env of [{}, { RENDER_GIT_COMMIT: 'abcdef0123456789' }]) {
      const oNoGit = loadCjsModule(orig, { filename: tmpServerFile, globals: { process: { env } } }).exports;
      const bNoGit = loadCjsModule(built, { filename: tmpServerFile, globals: { process: { env } } }).exports;
      assert.strictEqual(bNoGit, oNoGit);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parity: git command arguments, cwd, timeout, stdio, and RENDER_GIT_COMMIT fallback cases', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_VERSION_PATH');

  const scenarios = [
    { name: 'both git succeed', date: ' 2026-12-28 \n', commit: ' a29a67e\n', env: {} },
    { name: 'both git fail, no env', dateErr: true, commitErr: true, env: {} },
    { name: 'both git fail, long RENDER_GIT_COMMIT', dateErr: true, commitErr: true, env: { RENDER_GIT_COMMIT: '1234567890abcdef' } },
    { name: 'both git fail, 7-char RENDER_GIT_COMMIT', dateErr: true, commitErr: true, env: { RENDER_GIT_COMMIT: '1234567' } },
    { name: 'both git fail, 6-char RENDER_GIT_COMMIT', dateErr: true, commitErr: true, env: { RENDER_GIT_COMMIT: '123456' } },
    { name: 'date succeeds, commit fails, env set', date: '2026-11-05', commitErr: true, env: { RENDER_GIT_COMMIT: 'abcdef0123' } },
    { name: 'date succeeds, commit fails, no env', date: '2026-11-05', commitErr: true, env: {} },
    { name: 'date fails, commit succeeds', dateErr: true, commit: 'deadbee', env: { RENDER_GIT_COMMIT: 'ignored99' } },
    { name: 'empty git outputs fall back to env', date: '   ', commit: '', env: { RENDER_GIT_COMMIT: 'fedcba9876' } }
  ];

  for (const sc of scenarios) {
    const run = source => {
      const calls = [];
      const fakeCp = {
        execFileSync(cmd, args, opts) {
          calls.push({ cmd, args, opts });
          if (args[0] === 'log') {
            if (sc.dateErr) throw new Error('no git');
            return Buffer.from(sc.date);
          }
          if (sc.commitErr) throw new Error('no git');
          return Buffer.from(sc.commit);
        }
      };
      const mod = loadCjsModule(source, {
        filename: virtualFilename,
        mocks: { child_process: fakeCp },
        globals: { process: { env: { ...sc.env } } }
      });
      return { value: mod.exports, calls, required: mod.required };
    };
    const b = run(built);
    const o = run(orig);
    assert.deepStrictEqual(b, o, sc.name);
    // Explicitly assert git cwd and timeout
    assert.strictEqual(b.calls[0].opts.cwd, ROOT);
    assert.strictEqual(b.calls[0].opts.timeout, 3000);
    assert.deepStrictEqual(b.calls[0].opts.stdio, ['ignore', 'pipe', 'ignore']);
  }
});
