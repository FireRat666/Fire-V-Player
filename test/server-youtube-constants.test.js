'use strict';
// Build verification and side-by-side parity tests for server/youtube/constants.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const REL = 'youtube/constants';

test('committed server/youtube/constants.js matches fresh build and original exports', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'youtube/constants target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_YT_CONSTANTS_PATH');
  if (!process.env.FVP_TEST_YT_CONSTANTS_PATH) {
    assert.strictEqual(built, fresh, 'server/youtube/constants.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/youtube/constants.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/youtube/constants.js');
  assert.deepStrictEqual(builtMod.exports.SearchTypes, origMod.exports.SearchTypes);
  assert.ok(builtMod.exports.YouTubeURL instanceof URL);
  assert.strictEqual(builtMod.exports.YouTubeURL.href, origMod.exports.YouTubeURL.href);
});
