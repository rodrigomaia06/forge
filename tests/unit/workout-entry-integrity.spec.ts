import { expect, test } from '@playwright/test';
import {
  canonicalMeasurementText,
  displayMeasurementText,
  missingTrackingFields,
  parseDecimalEntry,
} from '../../src/domain/exercises/tracking';
import { upsertDailyMeasurement } from '../../src/domain/workouts/dailyMeasurements';
import { formatRangeEntry, rangeEntryValues } from '../../src/domain/workouts/rangeEntry';
import {
  createWorkout,
  duplicateWorkoutSet,
  hasWorkToPreserve,
  replaceWorkoutExercise,
} from '../../src/state/workoutMutations';
import type { WorkoutSet } from '../../src/types';

const empty: WorkoutSet = { id: 'set', weight: '', reps: '', completed: false };

test('measurement edits preserve canonical quantities and distinguish blank, zero and invalid text', () => {
  expect(Number(canonicalMeasurementText('220,462262', 'weight', 'imperial'))).toBeCloseTo(100, 5);
  expect(displayMeasurementText('100', 'weight', 'imperial')).toBe('220.462');
  expect(displayMeasurementText('100', 'weight', 'metric')).toBe('100');
  expect(rangeEntryValues('1–2', 'distance', 'imperial')).toEqual([1.609344, 3.218688]);
  expect(formatRangeEntry('distance', 1.609344, 3.218688, 'imperial')).toBe('1–2');
  expect(parseDecimalEntry('0')).toBe(0);
  expect(parseDecimalEntry('')).toBeNaN();
  expect(parseDecimalEntry('9e3')).toBeNaN();
  expect(missingTrackingFields('weight-reps', { ...empty, weight: '-10', reps: '0' })).toEqual(['weight', 'reps']);
  expect(missingTrackingFields('weighted-bodyweight', { ...empty, weight: '0', reps: '8,5' })).toEqual([]);
  expect(missingTrackingFields('distance-duration', {
    ...empty,
    measurements: [{ id: 'd', kind: 'distance', unit: 'km', value: 5 }],
  })).toEqual([]);
});

test('replacement clears old identity-specific work and duplicates start incomplete', () => {
  const workout = createWorkout({ exercises: [{ name: 'Bench', sets: [{ weight: '90', reps: '5' }] }] });
  const exercise = workout.exercises[0];
  const set = exercise.sets[0];
  set.completed = true;
  set.completedAt = 123;
  set.comment = 'Original effort';
  exercise.trackingOverride = 'weight-reps';
  expect(hasWorkToPreserve(exercise)).toBe(true);
  const replacement = replaceWorkoutExercise(exercise, {
    exerciseId: 'running',
    name: 'Running',
    trackingType: 'distance-duration',
  });
  expect(replacement.trackingOverride).toBeUndefined();
  expect(replacement.sets[0]).toMatchObject({ weight: '', reps: '', completed: false });
  expect(replacement.sets[0].id).not.toBe(set.id);

  const repeated = duplicateWorkoutSet(workout, exercise.id, set.id).exercises[0].sets[1];
  expect(repeated).toMatchObject({ weight: '90', reps: '5', completed: false });
  expect(repeated.id).not.toBe(set.id);
  expect(repeated.completedAt).toBeUndefined();
  expect(repeated.comment).toBeUndefined();
});

test('daily measurement quick log and edit share one record per measure and date', () => {
  const first = upsertDailyMeasurement([], 'bodyweight', '2026-03-05', 72.1);
  const updated = upsertDailyMeasurement(first, 'bodyweight', '2026-03-05', 0);
  expect(updated).toEqual([{ ...first[0], value: 0 }]);
  expect(upsertDailyMeasurement(updated, 'waist', '2026-03-05', 80)).toHaveLength(2);
});
