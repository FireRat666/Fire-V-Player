'use strict';
// Build verification and side-by-side behavioral parity tests for server/models/*.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const SHARED_DATA_TYPES = {
  STRING: Object.assign(function STRING(n) { return `STRING(${n})`; }, { tag: 'STRING' }),
  TEXT: 'TEXT',
  JSON: 'JSON'
};

function fakeSequelizeModule() {
  const initCalls = [];
  class FakeModel {
    static init(attributes, options) {
      initCalls.push({ className: this.name, attributes, options });
      return this;
    }
  }
  return { FakeModel, fakeDataTypes: SHARED_DATA_TYPES, initCalls };
}

async function verifyModelFactory(rel, envKey) {
  const target = SERVER_TARGETS.find(t => t.name === rel);
  assert.ok(target, `${rel} target should be configured in scripts/build.js`);
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(rel, envKey);
  if (!envKey || !process.env[envKey]) {
    assert.strictEqual(built, fresh, `server/${rel}.js is out of date; run \`npm run build\``);
  }
  assert.ok(built.startsWith(`// Generated from src/server/${rel}.ts by \`npm run build\`.`));

  const run = source => {
    const { FakeModel, fakeDataTypes, initCalls } = fakeSequelizeModule();
    const mod = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { sequelize: { Model: FakeModel } }
    });
    const fakeSeq = { dialect: 'postgres', marker: 'seq-instance' };
    const ModelClass = mod.exports(fakeSeq, fakeDataTypes);
    return {
      mod,
      modelName: ModelClass.name,
      extendsModel: Object.getPrototypeOf(ModelClass) === FakeModel,
      initCalls: initCalls.map(c => ({
        className: c.className,
        attributes: c.attributes,
        options: { ...c.options, sequelize: c.options.sequelize === fakeSeq ? '<same>' : '<diff>' }
      }))
    };
  };

  const o = run(orig);
  const b = run(built);
  assertExportParity(b.mod, o.mod, `server/${rel}.js`);
  assert.strictEqual(b.modelName, o.modelName);
  assert.strictEqual(b.extendsModel, true);
  assert.deepStrictEqual(b.initCalls, o.initCalls);
}

test('parity: server/models/blockedUser.js matches build, exports, and Sequelize schema', async () => {
  await verifyModelFactory('models/blockedUser', 'FVP_TEST_MODEL_BLOCKED_PATH');
});

test('parity: server/models/playerState.js matches build, exports, and Sequelize schema', async () => {
  await verifyModelFactory('models/playerState', 'FVP_TEST_MODEL_PLAYER_STATE_PATH');
});

test('parity: server/models/sharedLog.js matches build, exports, and Sequelize schema', async () => {
  await verifyModelFactory('models/sharedLog', 'FVP_TEST_MODEL_SHARED_LOG_PATH');
});
