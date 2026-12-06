import { expect, test } from '@playwright/test';
import { exerciseCatalog } from '../../src/data/exerciseCatalog';
import { canonicalizeExercise } from '../../src/data/exerciseCanonicalization';
import { bundledCatalogVersion, validateCatalog } from '../../src/data/catalog/loadCatalog';
import { normalizePersistedWorkout } from '../../src/data/workoutNormalization';
import { normalizeDataTransfer } from '../../src/data/dataTransferNormalization';
import { effectiveTracking } from '../../src/domain/exercises/tracking';
import type { Workout } from '../../src/types';

test('cardio catalogue uses movement measurements rather than strength defaults', () => {
  for (const id of ['kinetic-stairmaster', 'kinetic-step-mill', 'kinetic-rope-jumping']) {
    expect(exerciseCatalog.find((exercise) => exercise.id === id)?.trackingType).toBe('duration');
  }
  for (const exercise of exerciseCatalog.filter((item) => item.category === 'Cardio')) {
    expect(['weight-reps', 'bodyweight-reps']).not.toContain(exercise.trackingType);
  }
});

test('catalogue upgrade repairs saved cardio tracking and preserves entered sets', () => {
  const sets = [{ id: 'set-1', weight: '10', reps: '20', completed: true }];
  const saved = {
    id: 'instance',
    exerciseId: 'kinetic-stairmaster',
    name: 'Stairmaster',
    trackingType: 'weight-reps' as const,
    sets,
  };
  const corrected = canonicalizeExercise(saved);
  expect(corrected.trackingType).toBe('duration');
  expect(corrected.sets).toBe(sets);
  expect(corrected.exerciseId).toBe(saved.exerciseId);
  expect(bundledCatalogVersion).toBe(7);
  expect(validateCatalog()).toHaveLength(608);
  expect(canonicalizeExercise({ ...saved, exerciseId: 'custom-stairmaster' })).toEqual({
    ...saved,
    exerciseId: 'custom-stairmaster',
  });
});

test('archived running keeps its recorded mode and snapshot when loaded or transferred', () => {
  const workout: Workout = {
    id: 'old-run', name: 'Run', type: 'Cardio', startedAt: 1, completedAt: 2, note: '',
    exercises: [{
      id: 'run-block', exerciseId: 'running', name: 'Running', trackingType: 'duration',
      exerciseSnapshot: { id: 'running', name: 'Running', trackingType: 'duration', catalogueVersion: 1, primaryMuscle: 'calves' },
      sets: [{ id: 'run-set', weight: '', reps: '', completed: true, measurements: [{ id: 'time', kind: 'duration', unit: 'sec', value: 60 }] }],
    }],
  };
  const transfer = normalizeDataTransfer({
    settings: { workoutTypes: [], dailyMeasurementDefinitions: [], dailyMeasurementEntries: [] },
    plans: { plans: [], standaloneRoutines: [] },
    workouts: { activeWorkout: null, completedWorkouts: [workout] },
  });
  for (const loaded of [normalizePersistedWorkout(workout), transfer.workouts.completedWorkouts[0]]) {
    expect(effectiveTracking(loaded.exercises[0])).toBe('duration');
    expect(loaded.exercises[0].exerciseSnapshot).toEqual(workout.exercises[0].exerciseSnapshot);
    expect(loaded.exercises[0].sets).toEqual(workout.exercises[0].sets);
  }
});
