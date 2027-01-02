/** Settings changes show before they are stored, and a failed write takes back only its own change. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const { outputText } = ts.transpileModule(fs.readFileSync('src/state/preferencesQueue.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const { createPreferencesQueue } = new Function('exports', `${outputText}; return exports;`)({});

const initial = { sound: true, units: 'metric', entries: ['m1', 'm2'] };
const drop = (id) => (current) => ({ entries: current.entries.filter((item) => item !== id) });
const add = (id) => (current) => ({ entries: [...current.entries, id] });

/** Each write waits until the test ends it, well or badly. */
function setup() {
  let stored = initial;
  let shown = initial;
  const writes = [];
  const queue = createPreferencesQueue({
    initial,
    load: async () => stored,
    save: (next) => new Promise((resolve, reject) => {
      writes.push({
        succeed: () => { stored = next; resolve(); },
        fail: () => reject(new Error('disk full')),
      });
    }),
    publish: (next) => { shown = next; },
  });
  const end = async (how) => {
    await new Promise(setImmediate);
    writes.shift()[how]();
    await new Promise(setImmediate);
  };
  return { queue, end, shown: () => shown, stored: () => stored };
}

test('a change shows before its write ends, and resolves only after it', async () => {
  const app = setup();
  let done = false;
  const saved = app.queue.update({ sound: false }).then((ok) => { done = true; return ok; });
  assert.equal(app.shown().sound, false);
  assert.equal(app.stored().sound, true);
  assert.equal(done, false);
  await app.end('succeed');
  assert.equal(await saved, true);
  assert.equal(app.stored().sound, false);
});

test('a failed write takes its change back', async () => {
  const app = setup();
  const saved = app.queue.update({ sound: false });
  await app.end('fail');
  assert.equal(await saved, false);
  assert.deepEqual(app.shown(), initial);
});

test('a failed first write keeps later changes of another key and of the same one', async () => {
  const app = setup();
  const first = app.queue.update({ sound: false, units: 'imperial' });
  const second = app.queue.update({ units: 'other' });
  await app.end('fail');
  assert.equal(await first, false);
  assert.deepEqual(app.shown(), { ...initial, units: 'other' });
  await app.end('succeed');
  assert.equal(await second, true);
  assert.deepEqual(app.stored(), { ...initial, units: 'other' });
  assert.deepEqual(app.shown(), app.stored());
});

test('two quick changes of one list are both stored', async () => {
  const app = setup();
  app.queue.update(add('m3'));
  app.queue.update(add('m4'));
  await app.end('succeed');
  await app.end('succeed');
  assert.deepEqual(app.stored().entries, ['m1', 'm2', 'm3', 'm4']);
});

test('a failed delete keeps its record through the edit made after it', async () => {
  const app = setup();
  app.queue.update(drop('m1'));
  app.queue.update(add('m3'));
  assert.deepEqual(app.shown().entries, ['m2', 'm3']);
  await app.end('fail');
  assert.deepEqual(app.shown().entries, ['m1', 'm2', 'm3']);
  await app.end('succeed');
  assert.deepEqual(app.stored().entries, ['m1', 'm2', 'm3']);
});

test('a failed add does not come back with the delete made after it', async () => {
  const app = setup();
  app.queue.update(add('m3'));
  app.queue.update(drop('m2'));
  await app.end('fail');
  await app.end('succeed');
  assert.deepEqual(app.stored().entries, ['m1']);
  assert.deepEqual(app.shown(), app.stored());
});

test('a failed second write keeps the first one', async () => {
  const app = setup();
  app.queue.update(drop('m1'));
  app.queue.update({ sound: false });
  await app.end('succeed');
  await app.end('fail');
  assert.deepEqual(app.shown(), { ...initial, entries: ['m2'] });
});

test('a reload waits for the pending write, and a change made during it stays on screen', async () => {
  const app = setup();
  app.queue.update({ sound: false });
  const reloaded = app.queue.reload();
  app.queue.update(add('m3'));
  await app.end('succeed');
  await reloaded;
  assert.deepEqual(app.shown(), { ...initial, sound: false, entries: ['m1', 'm2', 'm3'] });
  await app.end('succeed');
  assert.deepEqual(app.stored(), app.shown());
  await app.queue.flush();
});

test('a change made while an import is replacing the settings keeps the imported ones', async () => {
  // The real repository, over the serial queue that database.ts gives to every write.
  let row = { ...initial, dailyMeasurementEntries: ['old'] };
  let tail = Promise.resolve();
  const db = {
    getFirstAsync: async () => ({ value_json: JSON.stringify(row) }),
    runAsync: async (sql, json) => { if (/INTO preferences/.test(sql)) row = JSON.parse(json); },
  };
  const inQueue = (work) => (tail = tail.then(() => work(db)));
  const mocks = {
    './database': { withDatabaseMaintenance: inQueue, withDatabaseTransaction: inQueue, database: async () => db },
    './settingsDefaults': {},
    './settingsPreferences': { parseSettingsPreferences: JSON.parse },
    './uniqueById': { uniqueById: (items) => items ?? [] },
  };
  const source = ts.transpileModule(fs.readFileSync('src/data/settingsRepository.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const repository = {};
  new Function('exports', 'require', source)(repository, (name) => mocks[name]);
  const queue = createPreferencesQueue({
    initial,
    load: repository.loadSettingsPreferences,
    save: repository.saveSettingsPreferences,
    publish: () => undefined,
  });
  await queue.reload();
  const imported = inQueue(async () => {
    await new Promise((done) => setTimeout(done, 20));
    row = { ...row, dailyMeasurementEntries: ['imported'] };
  });
  assert.equal(await queue.update({ sound: false }), true);
  await imported;
  assert.equal(row.sound, false);
  assert.deepEqual(row.dailyMeasurementEntries, ['imported']);
});

test('the weekly backup and iCloud switches give the selection haptic once', () => {
  const source = fs.readFileSync('src/screens/settings/SettingsDestinationScreen.tsx', 'utf8');
  for (const row of ['dataTransfer.weeklyBackup', 'dataTransfer.iCloudCopy']) {
    const props = source.slice(source.indexOf(`title={t('${row}')}`)).split('<ForgeSwitch')[0];
    assert.match(props, /haptic="none"/);
    assert.equal(props.match(/selectionHaptic\(\)/g)?.length, 1, row);
  }
});

test('a change after a failed load is written on top of the stored settings, never on the defaults', async () => {
  const stored = { ...initial, entries: ['mine'] };
  let broken = true;
  const written = [];
  let shown = initial;
  const queue = createPreferencesQueue({
    initial,
    load: async () => { if (broken) throw new Error('locked'); return stored; },
    save: async (next) => { written.push(next); },
    publish: (next) => { shown = next; },
  });
  await assert.rejects(queue.reload());
  assert.equal(await queue.update({ sound: false }), false);
  assert.deepEqual(written, []);
  assert.deepEqual(shown, initial);
  broken = false;
  assert.equal(await queue.update({ sound: false }), true);
  assert.deepEqual(written, [{ ...stored, sound: false }]);
  assert.deepEqual(shown, written[0]);
});
