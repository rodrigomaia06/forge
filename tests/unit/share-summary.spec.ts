import { expect, test } from '@playwright/test';
import { formatShareSetValues, shareExercises, shareTotals } from '../../src/screens/workoutShare/shareSummary';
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
    '80\u00a0kg × 8\u00a0reps',
  );
  expect(
    formatShareSetValues(set({ weight: '45.359237', reps: '1' }), 'weight-reps', 'imperial'),
  ).toBe('100\u00a0lb × 1\u00a0rep');
  expect(formatShareSetValues(set({ reps: '12' }), 'bodyweight-reps', 'metric')).toBe('12\u00a0reps');
  expect(formatShareSetValues(set({ weight: '100', reps: '5' }), 'weight-reps', 'imperial')).toBe(
    '220.5\u00a0lb × 5\u00a0reps',
  );
  expect(
    formatShareSetValues(set({ weight: '0.0226796', reps: '5' }), 'weight-reps', 'imperial'),
  ).toBe('0\u00a0lb × 5\u00a0reps');
  expect(
    formatShareSetValues(
      set({ weight: '9.0718474', reps: '5' }),
      'assisted-bodyweight',
      'imperial',
    ),
  ).toBe('−20\u00a0lb × 5\u00a0reps');
  expect(
    formatShareSetValues(
      set({ measurements: [{ id: 'd', kind: 'distance', unit: 'km', value: 0.048 }] }),
      'distance-duration',
      'imperial',
    ),
  ).toContain('0.03\u00a0mi');
  expect(formatShareSetValues(set({ weight: '100.25', reps: '5' }), 'weight-reps', 'metric')).toBe(
    '100.25\u00a0kg × 5\u00a0reps',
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
  expect(bench.bestSet).toBe('80\u00a0kg × 8\u00a0reps');
  expect(assisted.bestSet).toBe('−20\u00a0kg × 5\u00a0reps');
  expect(warm.bestSet).toBeNull();
});

test('zero added weight shows no sign', () => {
  const zero = set({ weight: '0', reps: '8' });
  expect(formatShareSetValues(zero, 'weighted-bodyweight', 'metric')).toBe('0\u00a0kg × 8\u00a0reps');
  expect(formatShareSetValues(zero, 'assisted-bodyweight', 'metric')).toBe('0\u00a0kg × 8\u00a0reps');
  expect(
    formatShareSetValues(set({ weight: '10', reps: '8' }), 'weighted-bodyweight', 'metric'),
  ).toBe('+10\u00a0kg × 8\u00a0reps');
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
  expect(shareExercises(run(1800, 1500), 'metric')[0].bestSet).toBe('5\u00a0km × 25:00');
  expect(shareExercises(run(1500, 1800), 'metric')[0].bestSet).toBe('5\u00a0km × 25:00');
});

test('S1 share counts only completed working sets', () => {
  const workout = {
    exercises: [
      {
        id: 'a',
        name: 'Bench',
        trackingType: 'weight-reps',
        sets: [
          set({ weight: '40', reps: '10', tag: 'Warm Up' }),
          set({ weight: '80', reps: '8' }),
          set({ weight: '80', reps: '8', completed: false }),
        ],
      },
    ],
  } as unknown as Workout;
  expect(shareTotals(workout).setCount).toBe(1);
  expect(shareExercises(workout, 'metric')[0].setCount).toBe(1);
});

test('S1 share set chips list performed sets only and "+N more" counts over them', () => {
  const sets = [
    set({ weight: '40', reps: '10', tag: 'Warm Up' }),
    set({ weight: '80', reps: '8', completed: false }),
    ...Array.from({ length: 11 }, () => set({ weight: '80', reps: '8' })),
    set({ weight: '80', reps: '8', completed: false }),
  ];
  const workout = {
    exercises: [{ id: 'a', name: 'Bench', trackingType: 'weight-reps', sets }],
  } as unknown as Workout;
  const [bench] = shareExercises(workout, 'metric');
  expect(bench.setCount).toBe(11);
  expect(bench.sets).toHaveLength(10);
  expect(bench.sets[0].label).toBe('W');
  expect(bench.hiddenSets).toBe(2);
});
