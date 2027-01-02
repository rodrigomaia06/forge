/**
 * Deletes and their Undo against the real repositories, native (SQLite) and web (AsyncStorage). Each case
 * compares complete dumps of the storage, row ids included, and then races an edit against the Undo.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

/** Key-value tables are read by key, so the row number that each replace gives them means nothing. */
const KEYED = ['forge_meta', 'app_state'];
const TABLES = ['forge_meta', 'preferences', 'plans', 'routines', 'workouts', 'custom_exercises', 'workout_types', 'app_state'];

/** One app start: the modules load again over the same storage. */
function start(platform) {
  const sqlite = new DatabaseSync(':memory:');
  const values = new Map();
  let failure = null;
  const write = (sql, args) => {
    if (failure && failure.test(sql)) throw new Error('disk full');
    return sqlite.prepare(sql).run(...args);
  };
  const db = {
    execAsync: async (sql) => sqlite.exec(sql),
    getFirstAsync: async (sql, ...args) => sqlite.prepare(sql).get(...args) ?? null,
    getAllAsync: async (sql, ...args) => sqlite.prepare(sql).all(...args),
    runAsync: async (sql, ...args) => write(sql, args),
    withTransactionAsync: async (work) => {
      sqlite.exec('BEGIN');
      try { await work(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  const storage = {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      if (failure && failure.test(key)) throw new Error('disk full');
      values.set(key, value);
    },
    removeItem: async (key) => void values.delete(key),
    multiGet: async (keys) => keys.map((key) => [key, values.get(key) ?? null]),
    multiSet: async (pairs) => pairs.forEach(([key, value]) => values.set(key, value)),
    multiRemove: async (keys) => keys.forEach((key) => values.delete(key)),
  };
  const mocks = {
    'expo-sqlite': { openDatabaseAsync: async () => db },
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    'react-native': { Platform: { OS: platform }, Share: {} },
    'expo-file-system': { Paths: {}, File: class {}, Directory: class {} },
    'expo-localization': { getLocales: () => [] },
  };
  const cache = new Map();
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    if (file.endsWith('.json')) return (module.exports = JSON.parse(fs.readFileSync(file, 'utf8')));
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    const resolve = (name) => {
      if (mocks[name]) return mocks[name];
      if (!name.startsWith('.')) return require(name);
      const base = path.resolve(path.dirname(file), name);
      const found = [base, ...(platform === 'web' ? [`${base}.web.ts`] : []), `${base}.ts`, `${base}/index.ts`]
        .find((item) => fs.existsSync(item) && fs.statSync(item).isFile());
      if (!found) throw new Error(`Cannot find ${name} from ${file}`);
      return load(found);
    };
    new Function('exports', 'require', 'module', outputText)(module.exports, resolve, module);
    return module.exports;
  };
  const use = (name) => load(path.resolve(`src/${name}${platform === 'web' && fs.existsSync(`src/${name}.web.ts`) ? '.web.ts' : '.ts'}`));
  const dump = () =>
    platform === 'web'
      ? Object.fromEntries([...values].sort(([left], [right]) => left.localeCompare(right)))
      : Object.fromEntries(TABLES.map((table) => [table, sqlite.prepare(KEYED.includes(table) ? `SELECT * FROM ${table} ORDER BY key` : `SELECT rowid AS "rowid_", * FROM ${table} ORDER BY rowid`).all().map((row) => ({ ...row }))]));
  return { use, dump, fail: (pattern) => { failure = pattern; } };
}

const set = (id, extra = {}) => ({ id, weight: '60', reps: '8', completed: true, ...extra });
const exercise = (id, extra = {}) => ({ id, exerciseId: 'my-row', name: 'My row', note: 'Slow', attributes: [{ label: 'Grip', value: 'Wide', icon: 'weight' }], sets: [set(`${id}-1`, { comment: 'Good', measurements: [{ id: `${id}-m`, kind: 'rpe', unit: 'rpe', value: 8 }] }), set(`${id}-2`)], supersetId: 'pair', restSeconds: 75, ...extra });
const workout = (id, completedAt, extra = {}) => ({ id, name: `Workout ${id}`, type: 'Strength', startedAt: completedAt - 1000, completedAt, note: 'n', routineId: 'r2', exercises: [exercise(`${id}-e`)], ...extra });
const routine = (id, planId) => ({ id, name: `Routine ${id}`, type: 'Strength', ...(planId ? { planId } : {}), createdAt: 5, updatedAt: 6, notes: 'x', exercises: [exercise(`${id}-e`)] });
const plans = () => ({
  plans: [
    { id: 'p1', name: 'One', createdAt: 1, updatedAt: 2, routines: [routine('r1', 'p1'), routine('r2', 'p1'), routine('r3', 'p1')] },
    { id: 'p2', name: 'Two', createdAt: 1, updatedAt: 2, routines: [] },
    { id: 'p3', name: 'Three', createdAt: 1, updatedAt: 2, routines: [routine('r6', 'p3')] },
  ],
  standaloneRoutines: [routine('r4'), routine('r5')],
});
const ids = (items) => items.map((item) => item.id);

for (const platform of ['native', 'web']) {
  const seedWorkouts = async (app) => {
    const repo = app.use('data/workoutRepository');
    await repo.loadWorkoutState();
    // Two that ended at the same moment: only their stored order tells them apart.
    for (const item of [workout('w1', 9000), workout('w2', 9000), workout('w3', 9000), workout('w4', 7000)]) await repo.appendCompletedWorkout(item);
    await repo.saveActiveWorkout(workout('live', 9900, { completedAt: null }));
    return repo;
  };

  for (const id of ['w1', 'w2', 'w3', 'w4'])
    test(`${platform}: Undo of a deleted workout (${id}) leaves the storage as it was`, async () => {
      const app = start(platform);
      const repo = await seedWorkouts(app);
      const before = app.dump();
      const deleted = await repo.deleteCompletedWorkoutRecord(id);
      assert.ok(!JSON.stringify(app.dump()).includes(`Workout ${id}`), 'the delete is stored at once');
      await repo.restoreCompletedWorkoutRecord(id, deleted);
      assert.deepEqual(app.dump(), before);
      await repo.restoreCompletedWorkoutRecord(id, deleted);
      assert.deepEqual(app.dump(), before, 'a second restore changes nothing');
    });

  test(`${platform}: a workout saved, edited or imported between the delete and Undo survives`, async () => {
    const app = start(platform);
    const repo = await seedWorkouts(app);
    const deleted = await repo.deleteCompletedWorkoutRecord('w4');
    await repo.appendCompletedWorkout(workout('new', 9500));
    await repo.updateCompletedWorkoutRecord(workout('w2', 9000, { note: 'edited' }));
    await repo.restoreCompletedWorkoutRecord('w4', deleted);
    const state = await repo.loadWorkoutState();
    assert.deepEqual(ids(state.completedWorkouts).sort(), ['new', 'w1', 'w2', 'w3', 'w4']);
    assert.equal(state.completedWorkouts.find((item) => item.id === 'w2').note, 'edited');
    assert.equal(state.activeWorkout.id, 'live');

    const again = await repo.deleteCompletedWorkoutRecord('w1');
    await repo.appendCompletedWorkout(workout('w1', 9000, { note: 'imported' }));
    await repo.restoreCompletedWorkoutRecord('w1', again);
    const after = await repo.loadWorkoutState();
    assert.equal(after.completedWorkouts.filter((item) => item.id === 'w1').length, 1);
    assert.equal(after.completedWorkouts.find((item) => item.id === 'w1').note, 'imported');
  });

  test(`${platform}: two deletes at once, a missing id, and a failed restore that is tried again`, async () => {
    const app = start(platform);
    const repo = await seedWorkouts(app);
    assert.equal(await repo.deleteCompletedWorkoutRecord('nothing'), null);
    const [, second] = await Promise.all([repo.deleteCompletedWorkoutRecord('w1'), repo.deleteCompletedWorkoutRecord('w2')]);
    app.fail(/INSERT INTO workouts|completed-workouts/);
    await assert.rejects(repo.restoreCompletedWorkoutRecord('w2', second), /disk full/);
    app.fail(null);
    await repo.restoreCompletedWorkoutRecord('w2', second);
    assert.deepEqual(ids((await repo.loadWorkoutState()).completedWorkouts).sort(), ['w2', 'w3', 'w4']);
  });

  const seedPlans = async (app) => {
    const repo = app.use('data/plansRepository');
    await repo.savePlansState(plans());
    return { repo, undo: app.use('state/undoMutations'), before: app.dump(), state: await repo.loadPlansState() };
  };
  const withoutRoutine = (state, id) => ({
    plans: state.plans.map((plan) => ({ ...plan, routines: plan.routines.filter((item) => item.id !== id) })),
    standaloneRoutines: state.standaloneRoutines.filter((item) => item.id !== id),
  });
  const withoutPlan = (state, id) => {
    const plan = state.plans.find((item) => item.id === id);
    const detached = plan.routines.map((item) => ({ ...item, planId: undefined, updatedAt: 99 }));
    return {
      deleted: { plan, order: ids(state.plans), detached },
      state: { plans: state.plans.filter((item) => item !== plan), standaloneRoutines: [...state.standaloneRoutines, ...detached] },
    };
  };

  for (const id of ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'])
    test(`${platform}: Undo of a deleted routine (${id}) leaves the storage as it was`, async () => {
      const app = start(platform);
      const { repo, undo, before, state } = await seedPlans(app);
      const deleted = undo.findDeletedRoutine(state, id);
      await repo.savePlansState(withoutRoutine(state, id));
      const stored = await repo.loadPlansState();
      assert.equal(undo.findDeletedRoutine(stored, id), null);
      await repo.savePlansState(undo.restoreRoutine(stored, deleted));
      assert.deepEqual(app.dump(), before);
    });

  for (const id of ['p1', 'p2', 'p3'])
    test(`${platform}: Undo of a deleted plan (${id}) leaves the storage as it was`, async () => {
      const app = start(platform);
      const { repo, undo, before, state } = await seedPlans(app);
      const after = withoutPlan(state, id);
      await repo.savePlansState(after.state);
      await repo.savePlansState(undo.restorePlan(after.state, after.deleted));
      assert.deepEqual(app.dump(), before);
    });

  test(`${platform}: a routine whose plan was deleted comes back standalone, and then the plan without it`, async () => {
    const app = start(platform);
    const { repo, undo, state } = await seedPlans(app);
    const deleted = undo.findDeletedRoutine(state, 'r2');
    const after = withoutPlan(withoutRoutine(state, 'r2'), 'p1');
    const withRoutine = undo.restoreRoutine(after.state, deleted);
    await repo.savePlansState(withRoutine);
    const stored = await repo.loadPlansState();
    const back = stored.standaloneRoutines.find((item) => item.id === 'r2');
    assert.ok(back && back.planId === undefined);
    assert.deepEqual(back.exercises, state.plans[0].routines[1].exercises);
    const plan = undo.restorePlan(withRoutine, after.deleted).plans.find((item) => item.id === 'p1');
    assert.deepEqual(ids(plan.routines), ['r1', 'r3']);
  });

  test(`${platform}: a deleted plan takes back edited routines with their edits and leaves moved or deleted ones`, async () => {
    const app = start(platform);
    const { undo, state } = await seedPlans(app);
    const after = withoutPlan(state, 'p1');
    const moved = after.state.standaloneRoutines.find((item) => item.id === 'r3');
    const now = {
      plans: after.state.plans.map((plan) => (plan.id === 'p2' ? { ...plan, routines: [{ ...moved, planId: 'p2' }] } : plan)),
      standaloneRoutines: after.state.standaloneRoutines
        .filter((item) => item.id !== 'r2' && item.id !== 'r3')
        .map((item) => (item.id === 'r1' ? { ...item, name: 'Edited', updatedAt: 120 } : item)),
    };
    const restored = undo.restorePlan(now, after.deleted);
    assert.deepEqual(ids(restored.plans), ['p1', 'p2', 'p3']);
    assert.deepEqual(ids(restored.plans[0].routines), ['r1']);
    assert.equal(restored.plans[0].routines[0].name, 'Edited');
    assert.equal(restored.plans[0].routines[0].planId, 'p1');
    assert.deepEqual(ids(restored.plans[1].routines), ['r3']);
    assert.deepEqual(ids(restored.standaloneRoutines), ['r4', 'r5']);
    assert.equal(undo.restorePlan(restored, after.deleted), restored, 'a plan that is back stays as it is');
  });

  const custom = (id) => ({ id, name: `Custom ${id}`, group: `Custom ${id}`, variation: 'Wide', equipmentIds: ['Cable'], category: 'Back', secondaryMuscles: ['Biceps'], trackingType: 'weight-reps', restSeconds: 75 });
  test(`${platform}: Undo of a deleted custom exercise leaves the storage as it was`, async () => {
    const app = start(platform);
    const repo = app.use('data/exerciseRepository');
    const { putBack } = app.use('data/uniqueById');
    await repo.saveCustomExercises(['c1', 'c2', 'c3'].map(custom));
    // Loading fills in what older records miss; the app then holds and stores that form.
    const list = await repo.loadCustomExercises();
    await repo.saveCustomExercises(list);
    const before = app.dump();
    assert.equal(list.length, 3);
    for (const item of list) {
      const kept = list.filter((other) => other !== item);
      await repo.saveCustomExercises(kept);
      await repo.saveCustomExercises(putBack(kept, [item], ids(list)));
      assert.deepEqual(app.dump(), before);
    }
  });

  const settings = async (app) => {
    const repo = app.use('data/settingsRepository');
    const entry = (id, definitionId, date, value) => ({ id, definitionId, date, value });
    const loaded = await repo.loadSettingsPreferences();
    await repo.saveSettingsPreferences({
      ...loaded,
      dailyMeasurementDefinitions: ['weight', 'waist', 'sleep'].map((id) => ({ id, name: id, unit: 'kg', icon: 'weight', color: '#112233' })),
      dailyMeasurementEntries: [entry('e1', 'waist', '2026-01-01', 1), entry('e2', 'weight', '2026-01-01', 2), entry('e3', 'waist', '2026-01-02', 3), entry('e4', 'sleep', '2026-01-02', 4)],
      workoutTypes: [...loaded.workoutTypes, { id: 't1', name: 'Mine', color: '#123456', icon: 'yoga', source: 'custom' }, { id: 't2', name: 'Last', color: '#654321', icon: 'golf', source: 'custom' }],
    });
    // Loading fills in the defaults; the app then holds and stores that form.
    const state = await repo.loadSettingsPreferences();
    await repo.saveSettingsPreferences(state);
    assert.equal(state.dailyMeasurementEntries.length, 4);
    return { repo, undo: app.use('state/undoMutations'), putBack: app.use('data/uniqueById').putBack, before: app.dump(), state };
  };

  test(`${platform}: Undo of a deleted measure or record leaves the storage as it was`, async () => {
    const app = start(platform);
    const { repo, undo, before, state } = await settings(app);
    for (const { id } of state.dailyMeasurementDefinitions) {
      const deleted = undo.findDeletedMeasure(state, id);
      const without = { ...state, dailyMeasurementDefinitions: state.dailyMeasurementDefinitions.filter((item) => item.id !== id), dailyMeasurementEntries: state.dailyMeasurementEntries.filter((item) => item.definitionId !== id) };
      await repo.saveSettingsPreferences(without);
      await repo.saveSettingsPreferences({ ...without, ...undo.restoreMeasure(without, deleted) });
      assert.deepEqual(app.dump(), before);
    }
    for (const entry of state.dailyMeasurementEntries) {
      const entries = state.dailyMeasurementEntries.filter((item) => item !== entry);
      await repo.saveSettingsPreferences({ ...state, dailyMeasurementEntries: entries });
      await repo.saveSettingsPreferences({ ...state, dailyMeasurementEntries: undo.restoreMeasurement(entries, entry, ids(state.dailyMeasurementEntries)) });
      assert.deepEqual(app.dump(), before);
      const newer = [...entries, { ...entry, id: 'again', value: 50 }];
      assert.deepEqual(undo.restoreMeasurement(newer, entry, ids(state.dailyMeasurementEntries)), newer, 'a newer value for that day wins');
    }
  });

  test(`${platform}: Undo of a deleted or hidden workout type leaves the storage as it was`, async () => {
    const app = start(platform);
    const { repo, undo, putBack, before, state } = await settings(app);
    for (const type of state.workoutTypes) {
      const kept = state.workoutTypes.filter((item) => item !== type);
      await repo.saveSettingsPreferences({ ...state, workoutTypes: kept });
      await repo.saveSettingsPreferences({ ...state, workoutTypes: putBack(kept, [type], ids(state.workoutTypes)) });
      assert.deepEqual(app.dump(), before);
      const hidden = state.workoutTypes.map((item) => (item === type ? { ...item, hidden: true, hasReferencedData: true } : item));
      await repo.saveSettingsPreferences({ ...state, workoutTypes: hidden });
      await repo.saveSettingsPreferences({ ...state, workoutTypes: undo.unhideWorkoutType(hidden, type) });
      assert.deepEqual(app.dump(), before);
    }
  });

  test(`${platform}: cleared logs come back, under what was recorded since`, async () => {
    const app = start(platform);
    const logs = app.use('data/diagnosticsRepository');
    assert.equal(await logs.clearDiagnostics(), null, 'nothing to clear');
    for (let index = 0; index < 80; index += 1) await logs.recordDiagnostic('operation-failed', 'unavailable');
    const before = app.dump();
    const cleared = await logs.clearDiagnostics();
    assert.deepEqual(await logs.loadDiagnostics(), []);
    await logs.restoreDiagnostics(cleared);
    assert.deepEqual(app.dump(), before);
    const again = await logs.clearDiagnostics();
    await logs.recordDiagnostic('data-imported');
    await logs.restoreDiagnostics(again);
    const merged = await logs.loadDiagnostics();
    assert.equal(merged.length, 80);
    assert.equal(merged[0].kind, 'data-imported');
  });
}

test('an exercise of the live workout comes back with its sets, note and group, and nothing logged since is lost', () => {
  const { restoreExercise, restoreStartTime } = start('web').use('state/undoMutations');
  const list = [exercise('a'), exercise('b'), exercise('c')];
  const order = ids(list);
  for (const before of list)
    assert.deepEqual(restoreExercise(list.filter((item) => item !== before), { before, order }, 'new'), list);
  const logged = { ...list[2], sets: [...list[2].sets, set('later')] };
  assert.deepEqual(restoreExercise([list[0], logged], { before: list[1], order }, 'new'), [list[0], list[1], logged]);
  assert.deepEqual(ids(restoreExercise([list[2], list[0]], { before: list[1], order }, 'new')), ['c', 'a', 'b'], 'after the exercise it followed');

  const after = { ...exercise('b', { name: 'Other' }), sets: [] };
  assert.deepEqual(restoreExercise([list[0], after, list[2]], { before: list[1], after, order }, 'new'), list);
  const used = { ...after, sets: [set('later')] };
  assert.deepEqual(restoreExercise([list[0], used, list[2]], { before: list[1], after, order }, 'new'), [list[0], list[1], { ...used, id: 'new' }, list[2]], 'both stay when the new one was used');
  assert.deepEqual(restoreExercise([list[0], list[2]], { before: list[1], after, order }, 'new'), list, 'the replacement was removed since');
  const inherited = { ...list[1], tracking: 'time', sets: list[1].sets.map((item) => ({ ...item, reps: '' })) };
  const back = { ...inherited, tracking: 'reps' };
  assert.deepEqual(restoreExercise([list[0], back, list[2]], { before: list[1], after: inherited, order }, 'new'), list, 'values it took over are not new work');
  const typed = { ...back, sets: back.sets.map((item, index) => (index ? item : { ...item, weight: '99' })) };
  assert.deepEqual(restoreExercise([list[0], typed, list[2]], { before: list[1], after: inherited, order }, 'new'), [list[0], list[1], { ...typed, id: 'new' }, list[2]], 'a value typed since is');

  const live = { id: 'live', startedAt: 100, durationSeconds: 7, exercises: list };
  const reset = { ...live, startedAt: 900, durationSeconds: 0, note: 'typed since' };
  assert.deepEqual(restoreStartTime(reset, live, 900), { ...live, note: 'typed since' });
  const chosen = { ...reset, startedAt: 500 };
  assert.equal(restoreStartTime(chosen, live, 900), chosen);
});
