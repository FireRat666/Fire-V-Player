'use strict';
// Build verification and side-by-side behavioral parity tests for server/config/config.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const REL = 'config/config';

test('committed server/config/config.js matches a fresh build, works via .sequelizerc, and preserves exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'config/config target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_CONFIG_PATH');
  if (!process.env.FVP_TEST_CONFIG_PATH) {
    assert.strictEqual(built, fresh, 'server/config/config.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/config/config.ts by `npm run build`.'));

  const fakeConsole = { log: function fakeLog() {} };
  const origMod = loadCjsModule(orig, { filename: virtualFilename, globals: { console: fakeConsole } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, globals: { console: fakeConsole } });
  assertExportParity(builtMod, origMod, 'server/config/config.js');
  assert.deepStrictEqual(builtMod.exports, origMod.exports);
  assert.strictEqual(builtMod.exports.development.logging, fakeConsole.log);
  assert.strictEqual(builtMod.exports.test.logging, false);
  assert.strictEqual(builtMod.exports.production.logging, false);

  // Verify .sequelizerc resolves to server/config/config.js and loads identically.
  const sequelizerc = require(path.join(ROOT, '.sequelizerc'));
  assert.strictEqual(sequelizerc.config, path.join(ROOT, 'server', 'config', 'config.js'));
  delete require.cache[sequelizerc.config];
  const loaded = require(sequelizerc.config);
  assert.deepStrictEqual(Object.keys(loaded), ['development', 'test', 'production']);
  assert.strictEqual(loaded.production.use_env_variable, 'DATABASE_URL');
  assert.strictEqual(loaded.production.dialect, 'postgres');
  assert.deepStrictEqual(loaded.production.dialectOptions, { ssl: { require: true, rejectUnauthorized: false } });
});
