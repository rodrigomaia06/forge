import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  parseStriveSnapshot,
  striveTables,
  type StriveSnapshot,
} from '../../src/data/striveImport';

// Anonymized derivative of a real Strive export (schema user_version 85, all tables kept).
function fixtureSnapshot(): StriveSnapshot {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('tests/fixtures/import-compat/strive-real-anonymized.sql', 'utf8'));
  const version = (db.prepare('PRAGMA user_version').get() as { user_version: number })
    .user_version;
  const tables = Object.fromEntries(
    striveTables.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()]),
  ) as unknown as StriveSnapshot['tables'];
  return { version, tables };
}

test('a real Strive export imports with its units, set types, notes, supersets and routines', () => {
  const draft = parseStriveSnapshot(fixtureSnapshot());
  expect(draft.issues).toEqual([]);
  expect(draft.workouts.map((workout) => [workout.name, workout.exercises.length])).toEqual([
    ['Workout A', 9],
    ['Workout B', 5],
    ['Workout C', 6],
  ]);
  const sets = draft.workouts.flatMap((workout) => workout.exercises.flatMap((e) => e.sets));
  // The real export also records 4 empty 0 x 0 placeholder sets; they are skipped and reported.
  expect(sets).toHaveLength(52);
  expect(draft.skipped).toMatchObject([{ key: 'empty-set', count: 4 }]);
  expect(sets.filter((set) => set.tag === 'Drop Set')).toHaveLength(6);
  // `partial` is an unsupported set type and imports as an untagged set.
  expect(sets.filter((set) => set.tag !== undefined && set.tag !== 'Drop Set')).toEqual([]);

  const [a, b] = draft.workouts;
  expect(a.note).toBe('Felt strong today');
  expect(a.durationSeconds).toBe(6720);
  const byName = (workout: typeof a, name: string) =>
    workout.exercises.find((e) => e.name === name)!;
  // Metric flags import as kilograms unchanged; kcal and timers are ignored.
  expect(byName(a, 'Dumbbell Renegade Row').sets[0].measurements).toMatchObject([
    { kind: 'weight', unit: 'kg', value: 27.5 },
    { kind: 'reps', unit: 'count', value: 12 },
  ]);
  expect(byName(a, 'Pull up')).toMatchObject({ trackingType: 'weighted-bodyweight' });
  expect(byName(a, 'Pull up').sets[1]).toMatchObject({ tag: 'Drop Set' });
  // Duration exercises keep seconds and join their superset partner.
  const duration = byName(a, 'Custom exercise 2');
  expect(duration.trackingType).toBe('duration');
  expect(duration.sets[0].measurements).toMatchObject([
    { kind: 'duration', unit: 'sec', value: 19 },
  ]);
  expect(duration.supersetId).toBeTruthy();
  expect(duration.supersetId).toBe(byName(a, 'Shrug (Dumbbell)').supersetId);
  // Per-exercise log notes import; routine-level and pinned notes do not.
  expect(byName(b, 'Dip').note).toBe('Easy tempo');
  expect(draft.workouts.filter((workout) => workout.exercises.some((e) => e.note))).toHaveLength(1);

  // Deleted routines are skipped; the three active ones import.
  expect(draft.routines?.map((routine) => routine.name)).toEqual([
    'Routine A',
    'Routine B',
    'Routine C',
  ]);
});
