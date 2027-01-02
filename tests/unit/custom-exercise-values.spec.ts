import { expect, test } from '@playwright/test';
import {
  canonicalMeasurementText,
  displayMeasurementText,
  previousMeasurementSummary,
  trackingChoices,
} from '../../src/domain/exercises/tracking';
import { createExerciseSnapshot } from '../../src/domain/exercises/exerciseSnapshot';
import { sanitizeCustomExercise } from '../../src/data/customExerciseSanitizer';
import { exerciseCatalog, type ExerciseCatalogItem } from '../../src/data/exerciseCatalog';

test('a custom Cardio exercise created without a tracking type offers Distance tracking', () => {
  const custom = {
    id: 'custom-1',
    name: 'Rollerblading',
    group: 'Rollerblading',
    category: 'Cardio',
    equipment: 'Bodyweight',
    aliases: [],
    workoutTypeIds: ['cardio'],
    primaryMuscle: '',
    secondaryMuscles: [],
  } as unknown as ExerciseCatalogItem;
  const choices = trackingChoices({ exerciseSnapshot: createExerciseSnapshot(custom) });
  expect(choices).toContain('distance');
  expect(choices).toContain('weight-reps');
});

test('a catalogue exercise tagged cardio keeps its own tracking choices', () => {
  const sledgehammer = exerciseCatalog.find((item) => item.id === 'kinetic-sledgehammer-swings')!;
  expect(trackingChoices({ exerciseSnapshot: createExerciseSnapshot(sledgehammer) })).toEqual(['weight-reps', 'duration-weight']);
});

test('read-only imperial values are rounded to one decimal (100 kg -> 220.5 lb)', () => {
  const summary = previousMeasurementSummary(
    { previousMeasurements: [{ id: 'm', kind: 'weight', unit: 'kg', value: 100 }] },
    'imperial',
  );
  expect(summary).toBe('220.5');
});

test('short-distance entries keep what was typed in m and yd', () => {
  for (const units of ['metric', 'imperial'] as const) {
    const stored = canonicalMeasurementText('12.34', 'distance', units, true);
    expect(displayMeasurementText(stored, 'distance', units, true)).toBe('12.34');
  }
  const stored = canonicalMeasurementText('12.34', 'distance', 'metric', true);
  expect(displayMeasurementText(stored, 'distance', 'metric', true, true)).toBe('12.3');
});

test('a stored custom exercise without a muscle gets none, and a saved "Accessories" is kept', () => {
  const stored = { id: 'c1', name: 'Sled', group: 'Sled', category: 'Full Body' };
  expect(sanitizeCustomExercise(stored)?.primaryMuscle).toBe('');
  expect(sanitizeCustomExercise({ ...stored, category: undefined })?.primaryMuscle).toBe('');
  expect(sanitizeCustomExercise({ ...stored, primaryMuscle: 'Accessories' })?.primaryMuscle).toBe('Accessories');
});

test('web custom-exercise reader fills the same defaults as native', async () => {
  const store = new Map<string, string>();
  const shim = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.assign(globalThis, { window: { localStorage: shim }, localStorage: shim });
  store.set(
    '@forge/custom-exercises',
    JSON.stringify([{ id: 'c1', name: 'Old', group: 'Old', trackingType: 'bogus' }, { bad: true }]),
  );
  const { loadCustomExercises } = await import('../../src/data/exerciseRepository.web');
  const items = await loadCustomExercises();
  expect(items).toHaveLength(1);
  expect(items[0].workoutTypeIds).toEqual(['strength']);
  expect(items[0].trackingType).toBeUndefined();
});
