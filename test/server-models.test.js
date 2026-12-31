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

test('parity: server/models/index.js discovers the exact same models in server/models/, filters files, and runs associate()', async () => {
  const path = require('node:path');
  const rel = 'models/index';
  const target = SERVER_TARGETS.find(t => t.name === rel);
  assert.ok(target, 'models/index target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(rel, 'FVP_TEST_MODEL_INDEX_PATH');
  if (!process.env.FVP_TEST_MODEL_INDEX_PATH) {
    assert.strictEqual(built, fresh, 'server/models/index.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/models/index.ts by `npm run build`.'));

  // 1. Null sequelize: skips directory read and exports { sequelize: null, Sequelize }.
  const fakeSeqPkg = { Sequelize: function FakeSeqClass() {}, DataTypes: SHARED_DATA_TYPES };
  const runNull = source => loadCjsModule(source, {
    filename: virtualFilename,
    mocks: {
      sequelize: fakeSeqPkg,
      '../db': { sequelize: null },
      fs: { readdirSync() { throw new Error('must not read dir when sequelize is null'); } }
    }
  });
  const oNull = runNull(orig);
  const bNull = runNull(built);
  assertExportParity(bNull, oNull, 'models/index (null sequelize)');
  assert.strictEqual(bNull.exports.sequelize, null);
  assert.strictEqual(bNull.exports.Sequelize, fakeSeqPkg.Sequelize);

  // 2. Real server/models/ directory scan (with mocked sequelize instance, no DB connection).
  const runRealDir = source => {
    const { FakeModel, fakeDataTypes, initCalls } = fakeSequelizeModule();
    const fakeSeqInstance = { dialect: 'postgres', id: 'real-dir-seq' };
    const loadedFiles = [];
    const mod = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: {
        sequelize: { Sequelize: fakeSeqPkg.Sequelize, DataTypes: fakeDataTypes, Model: FakeModel },
        '../db': { sequelize: fakeSeqInstance }
      },
      onRequire(spec) {
        if (spec.startsWith(path.dirname(virtualFilename))) {
          loadedFiles.push(path.basename(spec));
          const factoryMod = loadCjsModule(require('node:fs').readFileSync(spec, 'utf8'), {
            filename: spec,
            mocks: { sequelize: { Model: FakeModel } }
          });
          return factoryMod.exports;
        }
        return undefined;
      }
    });
    return {
      mod,
      loadedFiles,
      modelKeys: Object.keys(mod.exports).sort(),
      initTables: initCalls.map(c => c.options.tableName).sort()
    };
  };
  const oReal = runRealDir(orig);
  const bReal = runRealDir(built);
  assertExportParity(bReal.mod, oReal.mod, 'models/index (real dir)');
  assert.deepStrictEqual(bReal.loadedFiles, oReal.loadedFiles);
  assert.deepStrictEqual(bReal.modelKeys, ['BlockedUser', 'LyricsFix', 'PlayerState', 'Sequelize', 'SharedLog', 'sequelize']);
  assert.deepStrictEqual(bReal.initTables, ['blocked_users', 'lyrics_fixes', 'player_state', 'shared_logs']);

  // 3. Synthetic directory filtering + associate() ordering before db.sequelize/Sequelize assignment.
  const runSynthetic = source => {
    const associated = [];
    const fakeSeqInstance = { id: 'synth-seq' };
    const dirEntries = ['.hidden.js', 'index.js', 'alpha.js', 'beta.js', 'alpha.test.js', 'notes.md', 'extra.ts'];
    const dir = path.dirname(virtualFilename);
    const mod = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: {
        fs: { readdirSync: d => (d === dir ? dirEntries : []) },
        sequelize: fakeSeqPkg,
        '../db': { sequelize: fakeSeqInstance },
        [path.join(dir, 'alpha.js')]: (seq, dt) => ({
          name: 'Alpha',
          seqId: seq.id,
          hasDt: dt === SHARED_DATA_TYPES,
          associate(db) {
            associated.push(['Alpha', Object.keys(db).sort(), 'sequelize' in db]);
          }
        }),
        [path.join(dir, 'beta.js')]: (seq, dt) => ({
          name: 'Beta',
          seqId: seq.id,
          hasDt: dt === SHARED_DATA_TYPES
        })
      }
    });
    return {
      required: mod.required,
      keys: Object.keys(mod.exports).sort(),
      associated,
      hasSeq: mod.exports.sequelize === fakeSeqInstance,
      hasSeqCtor: mod.exports.Sequelize === fakeSeqPkg.Sequelize
    };
  };
  assert.deepStrictEqual(runSynthetic(built), runSynthetic(orig));
});
