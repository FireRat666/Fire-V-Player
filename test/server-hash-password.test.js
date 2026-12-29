'use strict';
// Build verification and side-by-side behavioral parity tests for server/hash-password.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const REL = 'hash-password';

test('committed server/hash-password.js matches a fresh build, uses only Node built-ins, and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'hash-password target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_HASH_PASSWORD_PATH');
  if (!process.env.FVP_TEST_HASH_PASSWORD_PATH) {
    assert.strictEqual(built, fresh, 'server/hash-password.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/hash-password.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/hash-password.js');
  assert.deepStrictEqual(builtMod.required, ['crypto', 'readline']);

  // Direct execution without TTY exits 1 with expected message (works standalone without npm install).
  let exitCode = 0;
  let stderr = '';
  try {
    execFileSync(process.execPath, [process.env.FVP_TEST_HASH_PASSWORD_PATH || path.join(ROOT, 'server', 'hash-password.js')], {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 5000
    });
  } catch (e) {
    exitCode = e.status;
    stderr = e.stderr.toString();
  }
  assert.strictEqual(exitCode, 1);
  assert.strictEqual(stderr.trim(), 'Run this in a terminal: npm run hash-password');
});

test('parity: hashPassword produces identical scrypt hashes and parameters', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_HASH_PASSWORD_PATH');

  function run(source) {
    const cryptoCalls = [];
    const fixedSalt = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
    const fakeCrypto = {
      randomBytes(n) {
        cryptoCalls.push(['randomBytes', n]);
        return fixedSalt.subarray(0, n);
      },
      scryptSync(pw, salt, keylen, opts) {
        cryptoCalls.push(['scryptSync', pw, salt.length, keylen, opts]);
        return crypto.scryptSync(pw, salt, keylen, opts);
      }
    };
    const { exports: { hashPassword } } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { crypto: fakeCrypto }
    });
    const out = [
      hashPassword('correct horse battery staple'),
      hashPassword('p\u00e4ss:word with colon'),
      hashPassword('')
    ];
    return { out, cryptoCalls };
  }

  const b = run(built);
  const o = run(orig);
  assert.deepStrictEqual(b, o);
  assert.match(b.out[0], /^scrypt:16384:8:1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
});

test('parity: CLI main() handles non-TTY, 11-char vs 12-char boundary, mismatch, and hidden echoing', () => {
  const origPath = path.join(ROOT, 'test', 'fixtures', 'server', 'hash-password.orig.txt');
  const builtPath = process.env.FVP_TEST_HASH_PASSWORD_PATH || path.join(ROOT, 'server', 'hash-password.js');

  const scenarios = [
    { name: 'non-TTY', isTTY: false, answers: [] },
    { name: '11 chars rejected', isTTY: true, answers: ['12345678901'] },
    { name: '12 chars mismatch', isTTY: true, answers: ['123456789012', '123456789013'] },
    { name: '12 chars success', isTTY: true, answers: ['123456789012', '123456789012'] }
  ];

  // Driver runs the file with require.main === module and deterministic crypto/readline/TTY mocks,
  // allowing real process.exit(code) to terminate the short-lived child cleanly.
  const driver = `
    const fs = require('node:fs');
    const crypto = require('node:crypto');
    const { loadCjsModule } = require(${JSON.stringify(path.join(ROOT, 'test', 'server-harness.js'))});
    const sourcePath = process.argv[1];
    const sc = JSON.parse(process.argv[2]);
    const writes = [];
    const rlEvents = [];
    const logs = [];
    let answerIdx = 0;
    const fixedSalt = Buffer.alloc(16, 0xab);
    const fakeCrypto = {
      randomBytes: n => fixedSalt.subarray(0, n),
      scryptSync: (pw, salt, keylen, opts) => crypto.scryptSync(pw, salt, keylen, opts)
    };
    const fakeReadline = {
      createInterface(opts) {
        rlEvents.push(['createInterface', !!opts.terminal]);
        const iface = {
          output: { write: s => writes.push(s) },
          _writeToOutput: () => {},
          question(q, cb) {
            rlEvents.push(['question', q]);
            iface._writeToOutput(q);
            iface._writeToOutput('s');
            iface._writeToOutput('e');
            iface._writeToOutput('c');
            const ans = sc.answers[answerIdx++];
            Promise.resolve().then(() => cb(ans));
          },
          close() { rlEvents.push(['close']); }
        };
        return iface;
      }
    };
    const fakeConsole = {
      log: (...a) => logs.push(['log', ...a]),
      error: (...a) => logs.push(['error', ...a])
    };
    const fakeProcess = {
      stdin: { isTTY: sc.isTTY },
      stdout: {},
      exit(code) {
        process.stdout.write(JSON.stringify({ exitCode: code, logs, writes, rlEvents }));
        process.exit(0);
      }
    };
    loadCjsModule(fs.readFileSync(sourcePath, 'utf8'), {
      filename: ${JSON.stringify(path.join(ROOT, 'server', 'hash-password.js'))},
      isMain: true,
      mocks: { crypto: fakeCrypto, readline: fakeReadline },
      globals: { console: fakeConsole, process: fakeProcess }
    });
    process.on('beforeExit', () => {
      process.stdout.write(JSON.stringify({ exitCode: 0, logs, writes, rlEvents }));
    });
  `;

  for (const sc of scenarios) {
    const run = filePath => JSON.parse(
      execFileSync(process.execPath, ['-e', driver, filePath, JSON.stringify(sc)], {
        encoding: 'utf8',
        timeout: 10000
      })
    );
    const b = run(builtPath);
    const o = run(origPath);
    assert.deepStrictEqual(b, o, sc.name);
    assert.ok(!b.writes.includes('s'), `${sc.name}: must hide typed characters`);
  }
});
