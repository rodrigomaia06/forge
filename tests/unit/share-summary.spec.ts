import { expect, test } from '@playwright/test';
import { formatShareSetValues, shareExercises } from '../../src/screens/workoutShare/shareSummary';
import type { Workout, WorkoutSet } from '../../src/types';

const set = (over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s${Math.random()}`,
  weight: '',
  reps: '',
  completed: true,
  ...over,
});

test('formats set values per tracking mode and unit', () => {
  expect(formatShareSetValues(set({ weight: '80', reps: '8' }), 'weight-reps', 'metric')).toBe(
    '80 kg × 8 reps',
  );
  expect(
    formatShareSetValues(set({ weight: '45.359237', reps: '1' }), 'weight-reps', 'imperial'),
  ).toBe('100 lb × 1 rep');
  expect(formatShareSetValues(set({ reps: '12' }), 'bodyweight-reps', 'metric')).toBe('12 reps');
  expect(formatShareSetValues(set({ weight: '100', reps: '5' }), 'weight-reps', 'imperial')).toBe(
    '220.5 lb × 5 reps',
  );
  expect(
    formatShareSetValues(set({ weight: '0.0226796', reps: '5' }), 'weight-reps', 'imperial'),
  ).toBe('0.1 lb × 5 reps');
  expect(
    formatShareSetValues(
      set({ weight: '9.0718474', reps: '5' }),
      'assisted-bodyweight',
      'imperial',
    ),
  ).toBe('−20 lb × 5 reps');
  expect(
    formatShareSetValues(
      set({ measurements: [{ id: 'd', kind: 'distance', unit: 'km', value: 0.048 }] }),
      'distance-duration',
      'imperial',
    ),
  ).toContain('0.03 mi');
  expect(formatShareSetValues(set({ weight: '100.25', reps: '5' }), 'weight-reps', 'metric')).toBe(
    '100.25 kg × 5 reps',
  );
  expect(formatShareSetValues(set(), 'weight-reps', 'metric')).toBe('Not recorded');
});

test('best set is the heaviest, ties by reps, and assistance prefers the least', () => {
  const workout = {
    exercises: [
      {
        id: 'a',
        name: 'Bench',
        trackingType: 'weight-reps',
        sets: [
          set({ weight: '80', reps: '6' }),
          set({ weight: '80', reps: '8' }),
          set({ weight: '60', reps: '12' }),
        ],
      },
      {
        id: 'b',
        name: 'Assisted pull-up',
        trackingType: 'assisted-bodyweight',
        sets: [set({ weight: '30', reps: '8' }), set({ weight: '20', reps: '5' })],
      },
      {
        id: 'c',
        name: 'Warm-up only',
        trackingType: 'weight-reps',
        sets: [set({ weight: '20', reps: '10', tag: 'Warm Up' })],
      },
    ],
  } as unknown as Workout;
  const [bench, assisted, warm] = shareExercises(workout, 'metric');
  expect(bench.bestSet).toBe('80 kg × 8 reps');
  expect(assisted.bestSet).toBe('−20 kg × 5 reps');
  expect(warm.bestSet).toBeNull();
});

test('zero added weight shows no sign', () => {
  const zero = set({ weight: '0', reps: '8' });
  expect(formatShareSetValues(zero, 'weighted-bodyweight', 'metric')).toBe('0 kg × 8 reps');
  expect(formatShareSetValues(zero, 'assisted-bodyweight', 'metric')).toBe('0 kg × 8 reps');
  expect(
    formatShareSetValues(set({ weight: '10', reps: '8' }), 'weighted-bodyweight', 'metric'),
  ).toBe('+10 kg × 8 reps');
});

test('equal distance prefers the shorter duration', () => {
  const run = (a: number, b: number) =>
    ({
      exercises: [
        {
          id: 'r',
          name: 'Run',
          trackingType: 'distance-duration',
          sets: [
            set({
              measurements: [
                { id: 'a1', kind: 'distance', unit: 'km', value: 5 },
                { id: 'a2', kind: 'duration', unit: 'sec', value: a },
              ],
            }),
            set({
              measurements: [
                { id: 'b1', kind: 'distance', unit: 'km', value: 5 },
                { id: 'b2', kind: 'duration', unit: 'sec', value: b },
              ],
            }),
          ],
        },
      ],
    }) as unknown as Workout;
  expect(shareExercises(run(1800, 1500), 'metric')[0].bestSet).toBe('5 km × 25:00');
  expect(shareExercises(run(1500, 1800), 'metric')[0].bestSet).toBe('5 km × 25:00');
});
