const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

function load(file, mocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: name => mocks[name] ?? {} });
  return exports;
}

const { FORGE_SCHEMA_SQL } = load('src/data/database.ts', {
  './catalog/loadCatalog': { bundledCatalogVersion: 1 },
});
const { migrateLegacyWorkoutData } = load('src/data/legacyWorkoutMigration.ts', {
  './savedRecordValidation': load('src/data/savedRecordValidation.ts'),
  './uniqueById': load('src/data/uniqueById.ts'),
});

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON; ' + FORGE_SCHEMA_SQL);
  const values = {
    '@forge/settings-preferences': '{"units":"imperial"}',
    '@forge/active-workout': '{"id":"active","startedAt":100}',
    '@forge/completed-workouts': '[{"id":"finished","startedAt":100,"completedAt":200}]',
  };
  let failAt = '';
  let cleanupFails = false;
  const db = {
    getFirstAsync: async (sql, ...args) => sqlite.prepare(sql).get(...args) ?? null,
    runAsync: async (sql, ...args) => {
      if (args[0] === failAt) throw new Error('Interrupted write');
      return sqlite.prepare(sql).run(...args);
    },
    withTransactionAsync: async (run) => {
      sqlite.exec('BEGIN');
      try { await run(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  const storage = {
    multiGet: async keys => keys.map(key => [key, values[key] ?? null]),
    multiRemove: async keys => {
      if (cleanupFails) throw new Error('Cleanup failed');
      for (const key of keys) delete values[key];
    },
  };
  return {
    sqlite, values, db, storage,
    failAt: id => { failAt = id; },
    failCleanup: fail => { cleanupFails = fail; },
    rows: () => sqlite.prepare('SELECT id, is_active FROM workouts ORDER BY id').all(),
  };
}

test('legacy migration rolls back records and marker together and can restart', async () => {
  const { sqlite, values, db, storage, failAt, rows } = fixture();
  failAt('active');
  await assert.rejects(migrateLegacyWorkoutData(db, storage), /Interrupted/);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM preferences').get().n, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM forge_meta').get().n, 0);
  assert.equal(rows().length, 0);
  assert.equal(Object.keys(values).length, 3);

  failAt('');
  await migrateLegacyWorkoutData(db, storage);
  assert.deepEqual(rows().map(({ id, is_active }) => [id, is_active]), [['active', 1], ['finished', 0]]);
  assert.deepEqual(values, {});
});

test('legacy migration resumes a partial install and cleanup retries without rewriting newer records', async () => {
  const { sqlite, values, db, storage, failCleanup, rows } = fixture();
  sqlite.prepare('INSERT INTO workouts VALUES (?, ?, ?, ?, ?)').run('finished', 1, null, 100, '{"id":"finished"}');
  sqlite.prepare('INSERT INTO preferences VALUES (1, ?)').run('{"units":"metric"}');

  failCleanup(true);
  await migrateLegacyWorkoutData(db, storage);
  assert.deepEqual(rows().map(({ id, is_active }) => [id, is_active]), [['active', 1], ['finished', 0]]);
  assert.equal(sqlite.prepare('SELECT value_json FROM preferences').get().value_json, '{"units":"metric"}');
  assert.equal(Object.keys(values).length, 3);
  failCleanup(false);
  await migrateLegacyWorkoutData(db, storage);
  assert.equal(rows().length, 2);
  assert.deepEqual(values, {});
});

test('unreadable legacy payload is retained in SQLite alongside healthy migrated records', async () => {
  const { sqlite, values, db, storage, rows } = fixture();
  values['@forge/completed-workouts'] = '{broken';
  await migrateLegacyWorkoutData(db, storage);
  assert.equal(rows().length, 1);
  assert.equal(sqlite.prepare('SELECT value FROM forge_meta WHERE key = ?')
    .get('legacy-v1-recovery:@forge/completed-workouts').value, '{broken');
  assert.deepEqual(values, {});
});
