'use strict';
// Build verification and side-by-side behavioral parity tests for server/db.js.
// Uses purely fake sequelize, umzug, and pg modules; never touches a real database.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  readServerSources,
  loadCjsModule,
  assertExportParity,
  createFakeClock,
  createLogCapture
} = require('./server-harness.js');

const REL = 'db';

function makeDbHarness(opts = {}) {
  const clock = createFakeClock(1_700_000_000_000);
  const logs = createLogCapture();
  const events = [];
  const typeParsers = [];
  const sequelizeCalls = [];
  const umzugCalls = [];
  const Op = { gte: Symbol.for('fvp.test.Op.gte') };
  const DataTypes = { STRING: Object.assign(n => `STRING(${n})`, { tag: 'STRING' }), TEXT: 'TEXT', JSON: 'JSON' };

  let seqCounter = 0;
  class FakeSequelize {
    constructor(url, options) {
      this._id = ++seqCounter;
      this._url = url;
      this._options = options;
      sequelizeCalls.push({
        id: this._id,
        url,
        options: {
          ...options,
          retry: {
            ...options.retry,
            match: options.retry.match.map(m => (m instanceof RegExp ? `re:${m.source}` : m))
          }
        }
      });
    }
    getDialect() {
      return opts.dialect || 'postgres';
    }
    getQueryInterface() {
      return { qiFor: this._id };
    }
    async authenticate() {
      events.push(['authenticate', this._id]);
      if (opts.authError) throw opts.authError;
    }
    async query(sql) {
      events.push(['query', this._id, sql.trim().replace(/\s+/g, ' ')]);
      if (opts.onQuery) await opts.onQuery(sql, this._id);
    }
    async transaction() {
      events.push(['transaction.begin', this._id]);
      return {
        id: `tx-${this._id}`,
        async commit() { events.push(['transaction.commit', this.id]); },
        async rollback() { events.push(['transaction.rollback', this.id]); }
      };
    }
    async close() {
      events.push(['close', this._id]);
    }
  }

  class FakeSequelizeStorage {
    constructor({ sequelize }) {
      this.sequelizeId = sequelize._id;
    }
  }

  class FakeUmzug {
    constructor(cfg) {
      umzugCalls.push({
        migrations: cfg.migrations,
        context: cfg.context,
        storageSeqId: cfg.storage.sequelizeId,
        logger: cfg.logger
      });
    }
    async up() {
      events.push(['umzug.up']);
      if (opts.migrationError) throw opts.migrationError;
    }
  }

  const fakePg = {
    types: {
      setTypeParser(oid, fn) {
        typeParsers.push([oid, fn('2026-01-01T00:00:00Z')]);
      }
    }
  };

  function makeFakeModelFactory(name, dataKey) {
    return (seq, dt) => {
      events.push(['initModel', name, seq._id, dt === DataTypes]);
      return {
        async findAll(q) {
          const serializedWhere = q && q.where && q.where.createdAt
            ? { createdAtGte: q.where.createdAt[Op.gte].toISOString() }
            : null;
          events.push(['findAll', name, seq._id, { raw: !!(q && q.raw), where: serializedWhere }]);
          if (opts.findAllErrors && opts.findAllErrors[dataKey]) throw opts.findAllErrors[dataKey];
          return (opts.sourceData && opts.sourceData[dataKey]) || [];
        },
        async destroy(q) {
          events.push(['destroy', name, seq._id, { where: q.where, truncate: q.truncate, tx: q.transaction.id }]);
        },
        async bulkCreate(rows, q) {
          events.push(['bulkCreate', name, seq._id, rows.length, { tx: q.transaction.id, ignoreDuplicates: !!q.ignoreDuplicates }]);
          if (opts.bulkCreateError && opts.bulkCreateError.model === name) throw opts.bulkCreateError.error;
        }
      };
    };
  }

  return {
    clock,
    logs,
    events,
    typeParsers,
    sequelizeCalls,
    umzugCalls,
    mocks: {
      sequelize: { Sequelize: FakeSequelize, DataTypes, Op },
      umzug: { Umzug: FakeUmzug, SequelizeStorage: FakeSequelizeStorage },
      pg: fakePg,
      './models/playerState': makeFakeModelFactory('PlayerState', 'states'),
      './models/blockedUser': makeFakeModelFactory('BlockedUser', 'blocked'),
      './models/sharedLog': makeFakeModelFactory('SharedLog', 'logs')
    }
  };
}

test('committed server/db.js matches a fresh build and preserves exact export shape and pg parsers', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'db target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_DB_PATH');
  if (!process.env.FVP_TEST_DB_PATH) {
    assert.strictEqual(built, fresh, 'server/db.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/db.ts by `npm run build`.'));

  const hO = makeDbHarness();
  const hB = makeDbHarness();
  const origMod = loadCjsModule(orig, { filename: virtualFilename, mocks: hO.mocks, globals: { process: { env: {} }, console: hO.logs.console } });
  const builtMod = loadCjsModule(built, { filename: virtualFilename, mocks: hB.mocks, globals: { process: { env: {} }, console: hB.logs.console } });
  assertExportParity(builtMod, origMod, 'server/db.js');
  assert.deepStrictEqual(hB.typeParsers, hO.typeParsers);
  assert.deepStrictEqual(hB.typeParsers, [
    [1184, '2026-01-01T00:00:00Z'],
    [1114, '2026-01-01T00:00:00Z']
  ]);
});

test('parity: URL SSL rewriting, initialization, RLS policies, and error handling', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_DB_PATH');

  const scenarios = [
    { name: 'no env URLs', env: {} },
    { name: 'plain DATABASE_URL', env: { DATABASE_URL: 'postgres://u:p@host:5432/db' } },
    { name: 'URL with existing query', env: { DATABASE_URL: 'postgres://u:p@host:5432/db?app=fvp' } },
    { name: 'URL with existing sslmode', env: { DATABASE_URL: 'postgres://u:p@host:5432/db?sslmode=verify-full' } },
    { name: 'non-postgres skips RLS', env: { DATABASE_URL: 'postgres://u:p@host/db' }, dialect: 'sqlite' },
    {
      name: 'RLS 42P01 and generic RLS error',
      env: { DATABASE_URL: 'postgres://u:p@host/db' },
      onQuery(sql) {
        if (sql.includes('blocked_users')) {
          throw Object.assign(new Error('no table'), { name: 'SequelizeDatabaseError', original: { code: '42P01' } });
        }
        if (sql.includes('shared_logs')) {
          throw new Error('permission denied');
        }
      }
    },
    {
      name: 'authenticate error falls back to in-memory',
      env: { DATABASE_URL: 'postgres://u:p@host/db' },
      authError: new Error('ECONNREFUSED')
    }
  ];

  for (const sc of scenarios) {
    const run = async source => {
      const h = makeDbHarness(sc);
      const mod = loadCjsModule(source, {
        filename: virtualFilename,
        mocks: h.mocks,
        globals: { process: { env: { ...sc.env } }, console: h.logs.console, Date: h.clock.Date }
      });
      const result = await mod.exports.initializeDatabase();
      return {
        hasSequelize: mod.exports.sequelize !== null,
        result,
        required: mod.required,
        sequelizeCalls: h.sequelizeCalls,
        umzugCalls: h.umzugCalls,
        events: h.events,
        logs: h.logs.entries
      };
    };

    const b = await run(built);
    const o = await run(orig);
    assert.deepStrictEqual(b, o, sc.name);
  }
});

test('parity: one-time data migration (full, missing source tables, empty, rollback, same/blank URL)', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_DB_PATH');
  const OLD_URL = 'postgres://user:pass@old-host.example.com:5432/old_database_name';
  const NEW_URL = 'postgres://user:pass@new-host.example.com:5432/new_database_name';

  const scenarios = [
    {
      name: 'full migration of all three tables',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: NEW_URL },
      sourceData: {
        states: [{ instanceId: 'room1', playerData: {} }],
        blocked: [{ userId: 'u1', name: 'Bad' }],
        logs: [{ code: 'ABC1234', text: 'log text' }]
      }
    },
    {
      name: 'source missing blocked_users and shared_logs tables (42P01)',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: NEW_URL },
      sourceData: { states: [{ instanceId: 'room1', playerData: {} }] },
      findAllErrors: {
        blocked: Object.assign(new Error('missing'), { original: { code: '42P01' } }),
        logs: Object.assign(new Error('missing'), { original: { code: '42P01' } })
      }
    },
    {
      name: 'source blocked_users fails with non-42P01 error',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: NEW_URL },
      sourceData: { states: [] },
      findAllErrors: { blocked: Object.assign(new Error('timeout'), { original: { code: '57014' } }) }
    },
    {
      name: 'all tables empty skips transaction but closes oldSequelize',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: NEW_URL },
      sourceData: { states: [], blocked: [], logs: [] }
    },
    {
      name: 'transaction failure rolls back and falls back to in-memory',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: NEW_URL },
      sourceData: { states: [{ instanceId: 'r', playerData: {} }], blocked: [{ userId: 'u1' }] },
      bulkCreateError: { model: 'BlockedUser', error: new Error('constraint violation') }
    },
    {
      name: 'same URL skips migration',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: OLD_URL }
    },
    {
      name: 'whitespace NEW_DATABASE_URL skips migration',
      env: { DATABASE_URL: OLD_URL, NEW_DATABASE_URL: '   ' }
    }
  ];

  for (const sc of scenarios) {
    const run = async source => {
      const h = makeDbHarness(sc);
      const mod = loadCjsModule(source, {
        filename: virtualFilename,
        mocks: h.mocks,
        globals: { process: { env: { ...sc.env } }, console: h.logs.console, Date: h.clock.Date }
      });
      const result = await mod.exports.initializeDatabase();
      return {
        result,
        required: mod.required,
        sequelizeCalls: h.sequelizeCalls,
        umzugCalls: h.umzugCalls,
        events: h.events,
        logs: h.logs.entries
      };
    };

    const b = await run(built);
    const o = await run(orig);
    assert.deepStrictEqual(b, o, sc.name);
  }
});
