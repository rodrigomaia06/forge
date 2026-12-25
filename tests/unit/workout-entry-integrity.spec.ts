import { expect, test } from '@playwright/test';
import {
  canonicalMeasurementText,
  displayMeasurementText,
  displayMeasurementUnit,
  measurementDisplay,
  measurementSummary,
  previousMeasurementSummary,
  trackingFieldLabel,
  usesShortDistance,
  missingTrackingFields,
  parseDecimalEntry,
} from '../../src/domain/exercises/tracking';
import { upsertDailyMeasurement } from '../../src/domain/workouts/dailyMeasurements';
import { formatRangeEntry, rangeEntryValues, recordedIntervalText } from '../../src/domain/workouts/rangeEntry';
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

test('short distances are entered in metres or yards and stored exactly in km', () => {
  // Metric: 40 m is stored as 0.04 km and shown back as 40 with no float tail.
  expect(canonicalMeasurementText('40', 'distance', 'metric', true)).toBe('0.04');
  expect(canonicalMeasurementText('25,5', 'distance', 'metric', true)).toBe('0.0255');
  expect(displayMeasurementText('0.04', 'distance', 'metric', true)).toBe('40');
  expect(displayMeasurementText('0.0255', 'distance', 'metric', true)).toBe('25.5');
  expect(displayMeasurementUnit('distance', 'metric', true)).toBe('m');
  expect(trackingFieldLabel('weight-distance', 'distance', 'metric', true)).toBe('m');
  // Imperial: 40 yd is 0.036576 km (1 yd = 0.9144 m) and shows back as 40.
  expect(canonicalMeasurementText('40', 'distance', 'imperial', true)).toBe('0.036576');
  expect(displayMeasurementText('0.036576', 'distance', 'imperial', true)).toBe('40');
  expect(displayMeasurementText('0.04', 'distance', 'imperial', true)).toBe('43.745');
  expect(displayMeasurementUnit('distance', 'imperial', true)).toBe('yd');
  expect(trackingFieldLabel('weight-distance', 'distance', 'imperial', true)).toBe('yd');
  // Round trips never show noise such as 39.999.
  for (const units of ['metric', 'imperial'] as const)
    for (const entry of ['1', '7', '12.5', '25', '33', '50', '100', '400'])
      expect(displayMeasurementText(canonicalMeasurementText(entry, 'distance', units, true), 'distance', units, true)).toBe(entry);
  // Without the flag distance still follows km / mi.
  expect(displayMeasurementText('0.04', 'distance', 'metric')).toBe('0.04');
  expect(displayMeasurementUnit('distance', 'imperial')).toBe('mi');
  expect(rangeEntryValues('25-50', 'distance', 'metric', true)).toEqual([0.025, 0.05]);
  expect(formatRangeEntry('distance', 0.025, 0.05, 'metric', true)).toBe('25–50');
  const carry = { id: 'set', weight: '', reps: '', completed: true, measurements: [{ id: 'd', kind: 'distance' as const, unit: 'km' as const, value: 0.04 }] };
  expect(measurementDisplay(carry, 'distance', 'metric', true)).toBe('40');
  expect(measurementSummary(carry, 'distance', 'imperial', true)).toBe('43.7 yd');
});

test('short distance applies to weight-distance and listed short cardio only', () => {
  expect(usesShortDistance({ exerciseId: 'farmers-carry', trackingType: 'weight-distance' })).toBe(true);
  expect(usesShortDistance({ exerciseId: 'sprint', trackingType: 'distance-duration' })).toBe(true);
  expect(usesShortDistance({ exerciseId: 'swimming', trackingType: 'distance-duration' })).toBe(true);
  expect(usesShortDistance({ exerciseId: 'running', trackingType: 'distance-duration' })).toBe(false);
  // A user override to a mode without distance never uses it.
  expect(usesShortDistance({ exerciseId: 'sprint', trackingType: 'distance-duration', trackingOverride: 'duration' })).toBe(false);
  expect(usesShortDistance({ exerciseId: 'bench', trackingType: 'weight-reps' })).toBe(false);
});

test('read-only imperial text rounds converted values; entry text keeps them exact', () => {
  // 32 kg is 70.5479 lb.
  expect(displayMeasurementText('32', 'weight', 'imperial', false, true)).toBe('70.5');
  expect(displayMeasurementText('32', 'weight', 'imperial')).toBe('70.548');
  // An entered 70.25 lb is stored as kg and must show 70.25 again in its input.
  const stored = canonicalMeasurementText('70.25', 'weight', 'imperial');
  expect(displayMeasurementText(stored, 'weight', 'imperial')).toBe('70.25');
  expect(displayMeasurementText(stored, 'weight', 'imperial', false, true)).toBe('70.3');
  expect(displayMeasurementText('-32', 'addedWeight', 'imperial', false, true)).toBe('-70.5');
  expect(displayMeasurementText('0.0227', 'weight', 'imperial', false, true)).toBe('0.1');
  expect(displayMeasurementText('0', 'weight', 'imperial', false, true)).toBe('0');
  expect(displayMeasurementText('32', 'weight', 'metric', false, true)).toBe('32');
  expect(displayMeasurementText('5', 'distance', 'imperial', false, true)).toBe('3.11');
  expect(displayMeasurementText('5', 'distance', 'imperial')).toBe('3.107');
  expect(displayMeasurementText('0.04', 'distance', 'imperial', true, true)).toBe('43.7');
  const set = {
    id: 's',
    weight: '32',
    reps: '5',
    completed: true,
    previousMeasurements: [
      { id: 'p1', kind: 'weight' as const, unit: 'kg' as const, value: 32 },
      { id: 'p2', kind: 'reps' as const, unit: 'count' as const, value: 5 },
    ],
  };
  expect(measurementDisplay(set, 'weight', 'imperial', false, true)).toBe('70.5');
  expect(measurementDisplay(set, 'weight', 'imperial')).toBe('70.548');
  expect(previousMeasurementSummary(set, 'imperial')).toBe('70.5 × 5');
  expect(formatRangeEntry('weight', 32, 40, 'imperial', false, true)).toBe('70.5–88.2');
});

test('routine interval text rounds read-only for placeholders but stays exact as an input value', () => {
  const set = { id: 's', weight: '', reps: '', completed: false, measurements: [{ id: 'w', kind: 'weight' as const, unit: 'kg' as const, value: 32 }] };
  expect(recordedIntervalText(set, 'weight', 'imperial')).toBe('70.548');
  expect(recordedIntervalText(set, 'weight', 'imperial', false, true)).toBe('70.5');
});
