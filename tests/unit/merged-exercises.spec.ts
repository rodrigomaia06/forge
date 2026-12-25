import { expect, test } from '@playwright/test';
import { bundledLegacyIdMap } from '../../src/data/catalog/loadCatalog';
import { exerciseCatalog } from '../../src/data/exerciseCatalog';
import { normalizeDataTransfer } from '../../src/data/dataTransferNormalization';
import { parseCsvMappings } from '../../src/data/csvImport/webStorage';
import { resolveCanonicalExercise } from '../../src/data/exerciseCanonicalization';
import {
  migrateRetiredExerciseIds,
  RETIRED_EXERCISE_IDS_MIGRATION_KEY,
} from '../../src/data/retiredExerciseMigration';
import type { MigrationDatabase } from '../../src/data/retiredExerciseMigration';
import { parseSettingsPreferences } from '../../src/data/settingsPreferences';
import { normalizePersistedWorkout } from '../../src/data/workoutNormalization';
import {
  exerciseProgress,
  exerciseSessions,
  progressScope,
} from '../../src/domain/exercises/progress';
import { exercisesWithAddedPrevious } from '../../src/domain/workouts/nextSessionTargets';
import type { Workout, WorkoutExercise } from '../../src/types';

// kept <- removed (audit D5 and D6)
const merged: Record<string, string[]> = {
  'treadmill-running': ['kinetic-running-treadmill', 'kinetic-jogging-treadmill'],
  'treadmill-walking': ['kinetic-walking-treadmill'],
  elliptical: ['kinetic-elliptical-trainer'],
  'stationary-bike': ['kinetic-bicycling-stationary', 'kinetic-recumbent-bike'],
  cycling: ['kinetic-bicycling'],
  'jump-rope': ['kinetic-rope-jumping'],
  'rowing-machine': ['kinetic-rowing-stationary'],
  'stair-climber': ['kinetic-stairmaster', 'kinetic-step-mill'],
  'trail-running': ['kinetic-trail-running-walking'],
  'foam-roll-hamstrings': ['kinetic-hamstring-smr'],
  'foam-roll-calves': ['kinetic-calves-smr'],
  'foam-roll-quads': ['kinetic-quadriceps-smr'],
  'hip-flexor-stretch': ['kinetic-kneeling-hip-flexor', 'kinetic-standing-hip-flexors'],
  'hamstring-stretch': ['kinetic-lying-hamstring'],
  'triceps-stretch': ['kinetic-overhead-triceps'],
  'chest-stretch': ['kinetic-behind-head-chest-stretch'],
};
const removedPairs = Object.entries(merged).flatMap(([kept, removed]) =>
  removed.map((id) => [id, kept] as const),
);
const sets = (seconds: number) => [
  {
    id: `s${seconds}`,
    weight: '',
    reps: '',
    completed: true,
    measurements: [{ id: `m${seconds}`, kind: 'duration' as const, unit: 'sec', value: seconds }],
  },
];
function workout(id: string, startedAt: number, exerciseId: string, seconds: number): Workout {
  const exercise = {
    id: `${id}-block`,
    exerciseId,
    name: 'Stairmaster',
    trackingType: 'duration',
    exerciseSnapshot: {
      id: exerciseId,
      name: 'Stairmaster',
      trackingType: 'duration',
      catalogueVersion: 7,
      primaryMuscle: 'quads',
    },
    sets: sets(seconds),
  } as WorkoutExercise;
  return {
    id,
    name: 'Cardio',
    type: 'Cardio',
    startedAt,
    completedAt: startedAt + 1000,
    note: '',
    exercises: [exercise],
  };
}

test('every removed duplicate resolves to its kept exercise and is gone from the catalogue', () => {
  expect(removedPairs).toHaveLength(20);
  for (const [removed, kept] of removedPairs) {
    expect(
      exerciseCatalog.some((exercise) => exercise.id === removed),
      removed,
    ).toBe(false);
    expect(
      exerciseCatalog.some((exercise) => exercise.id === kept),
      kept,
    ).toBe(true);
    expect(bundledLegacyIdMap[removed as keyof typeof bundledLegacyIdMap], removed).toBe(kept);
    expect(resolveCanonicalExercise(removed)?.id, removed).toBe(kept);
  }
});

test('removed exercise names stay searchable as aliases of the kept exercise', () => {
  const kept = exerciseCatalog.find((exercise) => exercise.id === 'stair-climber');
  expect(kept?.aliases).toEqual(expect.arrayContaining(['Stairmaster', 'Step Mill']));
});

test('history logged under a removed id shares progress and Previous values with the kept exercise', () => {
  const old = normalizePersistedWorkout(workout('old', 1_000_000, 'kinetic-stairmaster', 600));
  const recent = normalizePersistedWorkout(workout('new', 2_000_000, 'stair-climber', 900));
  expect(old.exercises[0].exerciseId).toBe('stair-climber');
  expect(old.exercises[0].exerciseSnapshot?.id).toBe('stair-climber');
  expect(old.exercises[0].sets).toEqual(workout('old', 1_000_000, 'x', 600).exercises[0].sets);
  const sessions = exerciseSessions(recent.exercises[0], [old, recent]);
  expect(sessions.map((session) => session.workout.id)).toEqual(['old', 'new']);
  expect(exerciseProgress(recent.exercises[0], sessions, 'longest-duration')).toHaveLength(2);
  const added = exercisesWithAddedPrevious(
    [{ ...recent.exercises[0], sets: [{ id: 'n', weight: '', reps: '', completed: false }] }],
    [old],
  );
  expect(added[0].sets[0].previousMeasurements?.[0]?.value).toBe(600);
});

function fakeDatabase(
  tables: Record<string, Map<string, string>>,
  meta = new Map<string, string>(),
  preferences?: { value: string },
) {
  const writes: string[] = [];
  const db: MigrationDatabase = {
    async getFirstAsync<T>(sql: string, ...params: string[]) {
      if (sql.includes('FROM forge_meta'))
        return (meta.has(params[0]) ? { value: meta.get(params[0]) } : null) as T | null;
      if (sql.includes('FROM preferences'))
        return (preferences ? { value_json: preferences.value } : null) as T | null;
      throw new Error(sql);
    },
    async getAllAsync<T>(sql: string) {
      const table = /FROM (\w+)/.exec(sql)![1];
      return [...tables[table]].map(([id, value_json]) => ({ id, value_json })) as T[];
    },
    async runAsync(sql: string, ...params: string[]) {
      writes.push(sql);
      if (sql.startsWith('UPDATE preferences')) preferences!.value = params[0];
      else if (sql.startsWith('UPDATE forge_meta')) meta.set(params[1], params[0]);
      else if (sql.startsWith('INSERT OR REPLACE INTO forge_meta')) meta.set(params[0], params[1]);
      else tables[/UPDATE (\w+)/.exec(sql)![1]].set(params[1], params[0]);
      return undefined;
    },
  };
  return { db, writes, meta };
}

test('migration rewrites stored workouts, routines, plans, preferences and saved CSV matches, once', async () => {
  const routine = {
    id: 'r1',
    name: 'Cardio',
    exercises: [
      {
        id: 'b',
        exerciseId: 'kinetic-step-mill',
        name: 'Step Mill',
        trackingType: 'duration',
        sets: [],
      },
    ],
  };
  const scope = JSON.stringify(['id:kinetic-stairmaster', 'duration', 'longest-duration']);
  const keptScope = JSON.stringify(['id:stair-climber', 'duration', 'longest-duration']);
  const tables = {
    workouts: new Map([
      ['old', JSON.stringify(workout('old', 1_000_000, 'kinetic-stairmaster', 600))],
    ]),
    routines: new Map([['r1', JSON.stringify(routine)]]),
    plans: new Map([
      ['p1', JSON.stringify({ id: 'p1', name: 'Plan', routines: [{ ...routine, id: 'r2' }] })],
    ]),
  };
  const preferences = {
    value: JSON.stringify({
      exerciseRestSeconds: { 'kinetic-stairmaster': 45, 'stair-climber': 60, 'custom-x': 10 },
      exerciseLeadSide: { 'kinetic-step-mill': 'left' },
      exerciseProgressOverrides: {
        [scope]: { old: 'exclude', shared: 'include' },
        [keptScope]: { shared: 'exclude' },
      },
    }),
  };
  const meta = new Map([
    [
      'csv-exercise-mappings-v1',
      JSON.stringify({ 'step mill': 'kinetic-step-mill', bench: 'barbell-bench-press' }),
    ],
  ]);
  const first = fakeDatabase(tables, meta, preferences);
  await migrateRetiredExerciseIds(first.db);

  const stored = JSON.parse(tables.workouts.get('old')!);
  expect(stored.exercises[0]).toMatchObject({
    exerciseId: 'stair-climber',
    trackingType: 'duration',
    exerciseSnapshot: { id: 'stair-climber' },
  });
  expect(stored.exercises[0].sets).toEqual(workout('old', 1, 'x', 600).exercises[0].sets);
  expect(JSON.parse(tables.routines.get('r1')!).exercises[0].exerciseId).toBe('stair-climber');
  expect(JSON.parse(tables.plans.get('p1')!).routines[0].exercises[0].exerciseId).toBe(
    'stair-climber',
  );
  const prefs = JSON.parse(preferences.value);
  expect(prefs.exerciseRestSeconds).toEqual({ 'stair-climber': 60, 'custom-x': 10 }); // kept id's own value wins
  expect(prefs.exerciseLeadSide).toEqual({ 'stair-climber': 'left' });
  expect(prefs.exerciseProgressOverrides).toEqual({
    [keptScope]: { old: 'exclude', shared: 'exclude' },
  });
  expect(JSON.parse(meta.get('csv-exercise-mappings-v1')!)).toEqual({
    'step mill': 'stair-climber',
    bench: 'barbell-bench-press',
  });
  expect(meta.get(RETIRED_EXERCISE_IDS_MIGRATION_KEY)).toBe('1');

  const snapshot = JSON.stringify([tables, [...meta], preferences]);
  const second = fakeDatabase(tables, meta, preferences);
  await migrateRetiredExerciseIds(second.db);
  expect(second.writes).toEqual([]);
  // Even without the marker the rewrite is a fixed point.
  meta.delete(RETIRED_EXERCISE_IDS_MIGRATION_KEY);
  const third = fakeDatabase(tables, meta, preferences);
  await migrateRetiredExerciseIds(third.db);
  expect(third.writes).toEqual(['INSERT OR REPLACE INTO forge_meta (key, value) VALUES (?, ?)']);
  expect(
    JSON.stringify([
      tables,
      [...meta].filter(([key]) => key !== RETIRED_EXERCISE_IDS_MIGRATION_KEY),
      preferences,
    ]),
  ).toBe(
    snapshot
      .replace(`["${RETIRED_EXERCISE_IDS_MIGRATION_KEY}","1"],`, '')
      .replace(`,["${RETIRED_EXERCISE_IDS_MIGRATION_KEY}","1"]`, ''),
  );
});

test('loading settings and saved CSV matches follows retired ids without a migration', () => {
  const scope = JSON.stringify(['id:kinetic-step-mill', 'duration', 'longest-duration']);
  const settings = parseSettingsPreferences(
    JSON.stringify({
      exerciseRestSeconds: { 'kinetic-step-mill': 45 },
      exerciseProgressOverrides: { [scope]: { w1: 'exclude' } },
    }),
  );
  expect(settings.exerciseRestSeconds).toEqual({ 'stair-climber': 45 });
  expect(Object.keys(settings.exerciseProgressOverrides)).toEqual([
    JSON.stringify(['id:stair-climber', 'duration', 'longest-duration']),
  ]);
  expect(parseCsvMappings(JSON.stringify({ rope: 'kinetic-rope-jumping' }))).toEqual({
    rope: 'jump-rope',
  });
});

test('importing an old backup maps removed ids in workouts, routines, plans and settings', () => {
  const old = workout('old', 1_000_000, 'kinetic-hamstring-smr', 120);
  const transfer = normalizeDataTransfer({
    settings: {
      workoutTypes: [],
      dailyMeasurementDefinitions: [],
      dailyMeasurementEntries: [],
      exerciseLeadSide: { 'kinetic-hamstring-smr': 'right' },
    },
    plans: {
      plans: [
        {
          id: 'p',
          name: 'P',
          routines: [
            {
              id: 'r',
              name: 'R',
              exercises: [
                {
                  id: 'e',
                  exerciseId: 'kinetic-lying-hamstring',
                  name: 'Lying Hamstring',
                  trackingType: 'duration',
                  sets: [],
                },
              ],
            },
          ],
        },
      ],
      standaloneRoutines: [],
    },
    workouts: { activeWorkout: null, completedWorkouts: [old] },
  });
  expect(transfer.workouts.completedWorkouts[0].exercises[0]).toMatchObject({
    exerciseId: 'foam-roll-hamstrings',
    exerciseSnapshot: { id: 'foam-roll-hamstrings' },
    trackingType: 'duration',
  });
  expect(transfer.plans.plans[0].routines[0].exercises[0].exerciseId).toBe('hamstring-stretch');
  expect(transfer.settings.exerciseLeadSide).toEqual({ 'foam-roll-hamstrings': 'right' });
  expect(
    progressScope(transfer.workouts.completedWorkouts[0].exercises[0], 'longest-duration'),
  ).toContain('id:foam-roll-hamstrings');
});
