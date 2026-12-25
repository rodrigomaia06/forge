import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseWorkoutCsv } from '../../src/data/csvImport/parse';

// Real exports published under open licences; see tests/fixtures/import-compat/README.md.
const fixture = (name: string) =>
  readFileSync(resolve('tests/fixtures/import-compat', name), 'utf8');
const allSets = (draft: ReturnType<typeof parseWorkoutCsv>) =>
  draft.workouts.flatMap((workout) => workout.exercises.flatMap((exercise) => exercise.sets));

test('a real FitNotes Android export with comments and lbs imports every row', () => {
  const draft = parseWorkoutCsv(fixture('fitnotes-android-comments-public.csv'));
  expect(draft.source).toBe('fitnotes');
  expect(draft.issues).toEqual([]);
  expect(draft.requirements).toEqual([]);
  // 750 source rows on 141 dates; an exercise interleaved with another starts a new block (186).
  expect(draft.workouts).toHaveLength(141);
  expect(draft.workouts.reduce((n, workout) => n + workout.exercises.length, 0)).toBe(186);
  const sets = allSets(draft);
  expect(sets).toHaveLength(750);
  expect(sets.filter((set) => set.comment)).toHaveLength(6);
  // 45 lbs is stored as kilograms.
  expect(sets[0].measurements?.[0]).toMatchObject({ kind: 'weight', unit: 'kg' });
  expect(sets[0].measurements?.[0].value).toBeCloseTo(20.4117, 3);
});

test('a real Hevy metric export imports two sessions with all sets', () => {
  const draft = parseWorkoutCsv(fixture('hevy-metric-public.csv'));
  expect(draft.source).toBe('hevy');
  expect(draft.issues).toEqual([]);
  expect(draft.requirements).toEqual([]);
  expect(draft.workouts).toHaveLength(2);
  expect(draft.workouts.flatMap((workout) => workout.exercises)).toHaveLength(6);
  expect(allSets(draft)).toHaveLength(22);
  expect(
    allSets(draft)[0].measurements?.map(({ kind, unit, value }) => [kind, unit, value]),
  ).toEqual([
    ['weight', 'kg', 48],
    ['reps', 'count', 13],
  ]);
});

test('a real classic Strong export asks for the weight unit, then imports all sets', () => {
  const text = fixture('strong-classic-public.csv');
  const asked = parseWorkoutCsv(text);
  expect(asked.requirements).toEqual(['weightUnit']);
  expect(asked.workouts).toHaveLength(0);
  const draft = parseWorkoutCsv(text, { weightUnit: 'kg' });
  expect(draft.source).toBe('strong');
  expect(draft.issues).toEqual([]);
  expect(draft.workouts).toHaveLength(2);
  expect(draft.workouts.flatMap((workout) => workout.exercises)).toHaveLength(6);
  expect(allSets(draft)).toHaveLength(30);
});

// Hand-written rows with the header and value shape of the current Strong app: decimal
// reps and seconds, `Rest Timer` rows between sets and an `F` failure order.
const strongCurrent = [
  'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
  '2025-01-02 07:00:00,"Day A",48m,"Squat (Barbell)",1,95.0,5.0,0,0.0,"","",',
  '2025-01-02 07:00:00,"Day A",48m,"Squat (Barbell)",Rest Timer,0,0.0,0,120.0,,,',
  '2025-01-02 07:00:00,"Day A",48m,"Squat (Barbell)",2,95.0,5.0,0,0.0,,,',
  '2025-01-02 07:00:00,"Day A",48m,"Squat (Barbell)",Rest Timer,0,0.0,0,90.0,,,',
  '2025-01-02 07:00:00,"Day A",48m,"Squat (Barbell)",F,95.0,3.0,0,0.0,,,',
].join('\n');

test('current Strong rows skip and count rest timers and map F to Failure', () => {
  const draft = parseWorkoutCsv(strongCurrent, { weightUnit: 'kg' });
  expect(draft.issues).toEqual([]);
  expect(draft.skipped?.map(({ key, count }) => [key, count])).toEqual([['rest-timer', 2]]);
  const sets = allSets(draft);
  expect(sets.map((set) => set.tag ?? '')).toEqual(['', '', 'Failure']);
  expect(sets[2].measurements?.find((m) => m.kind === 'reps')?.value).toBe(3);
  expect(draft.workouts[0].durationSeconds).toBe(2880);
});
