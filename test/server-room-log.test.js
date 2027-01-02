'use strict';
// Build verification and side-by-side behavioral parity tests for server/room-log.js.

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

const REL = 'room-log';

test('committed server/room-log.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'room-log target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ROOM_LOG_PATH');
  if (!process.env.FVP_TEST_ROOM_LOG_PATH) {
    assert.strictEqual(built, fresh, 'server/room-log.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/room-log.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assertExportParity(builtMod, origMod, 'server/room-log.js');

  const directPath = path.join(ROOT, 'server', 'room-log.js');
  delete require.cache[directPath];
  const required = require(directPath);
  assert.strictEqual(required.roomForLog('room private:abc'), 'room private:[redacted]');
});

test('parity: roomForLog redacts all private keys and leaves other values untouched', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ROOM_LOG_PATH');
  const origExp = loadCjsModule(orig, { filename: virtualFilename }).exports;
  const builtExp = loadCjsModule(built, { filename: virtualFilename }).exports;

  const inputs = [
    'public-room',
    'space private:secret123',
    'a private:one and b private:two/three?x=1',
    'private:nospace',
    ' private:',
    ' private:k1\n private:k2',
    '',
    null,
    undefined,
    42,
    false,
    { id: 'space private:abc' }
  ];

  for (const input of inputs) {
    assert.deepStrictEqual(builtExp.roomForLog(input), origExp.roomForLog(input));
  }
  assert.strictEqual(builtExp.roomForLog('a private:k1 b private:k2'), 'a private:[redacted] b private:[redacted]');
  assert.strictEqual(builtExp.roomForLog(null), null);
});

test('parity: errorForLog redacts private keys, strips SQL/params, handles parent/original causes and stack frames', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_ROOM_LOG_PATH');
  const origExp = loadCjsModule(orig, { filename: virtualFilename }).exports;
  const builtExp = loadCjsModule(built, { filename: virtualFilename }).exports;

  const errWithParentAndSql = Object.assign(new Error('failed for room private:topsecret'), {
    name: 'SequelizeDatabaseError',
    sql: 'SELECT * FROM player_state WHERE instance_id = $1',
    parameters: ['room private:should-never-appear'],
    parent: { code: '42P01', message: 'relation missing for room private:pgsecret' },
    original: { code: 'OTHER', message: 'ignored because parent exists' },
    stack: 'SequelizeDatabaseError: failed for room private:topsecret\n    at Query.run (/app/seq.js:10:5)\nnot a frame\n\tat next (/app/db.js:20:3)'
  });

  const cases = [
    null,
    undefined,
    'plain string with private:secret',
    123,
    false,
    {},
    { message: 'no name, no stack' },
    { name: 'CustomErr', message: '' },
    errWithParentAndSql,
    {
      name: 'SequelizeError',
      message: 'same msg',
      original: { code: '23505', message: 'same msg' },
      stack: 'SequelizeError: same msg\n    at save (/app/db.js:1:1)'
    },
    {
      name: 'SequelizeError',
      message: 'outer msg',
      original: { message: 'inner private:key123' }
    },
    {
      name: 'SequelizeError',
      message: 'outer msg',
      original: { code: 'ECONNRESET' }
    },
    {
      name: 'SequelizeError',
      message: 'outer msg',
      original: {}
    },
    {
      name: 'SequelizeError',
      message: 'outer msg',
      parent: 'non-object-cause'
    }
  ];

  for (const c of cases) {
    const b = builtExp.errorForLog(c);
    const o = origExp.errorForLog(c);
    assert.strictEqual(b, o);
    assert.ok(!b.includes('should-never-appear'), 'must not leak SQL parameters');
    assert.ok(!b.includes('topsecret'), 'must not leak private key in message');
    assert.ok(!b.includes('pgsecret'), 'must not leak private key in cause');
    assert.ok(!b.includes('key123'), 'must not leak private key in original');
  }
});
