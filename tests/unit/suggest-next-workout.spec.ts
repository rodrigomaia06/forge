import { expect, test } from '@playwright/test';
import { suggestNextWorkout } from '../../src/domain/workouts/suggestNextWorkout';
import type { Workout, WorkoutPlan, WorkoutRoutine } from '../../src/types';

function routine(id: string, name = id, planId?: string): WorkoutRoutine {
  return { id, name, type: 'Strength', exercises: [], planId, createdAt: 0, updatedAt: 0 };
}

function plan(id: string, routines: WorkoutRoutine[]): WorkoutPlan {
  return { id, name: id, routines, createdAt: 0, updatedAt: 0 };
}

function workout(overrides: Partial<Workout> & { completedAt: number }): Workout {
  return {
    id: `w-${overrides.completedAt}-${overrides.routineId ?? 'x'}`,
    name: 'Session',
    type: 'Strength',
    startedAt: overrides.completedAt - 3600_000,
    note: '',
    exercises: [],
    ...overrides,
  };
}

const MON = new Date(2026, 0, 5, 12); // Monday 5 Jan 2026
const day = (offset: number, hour = 10): number => new Date(2026, 0, 5 + offset, hour).getTime();

test('rotates to the next routine in the plan you last trained', () => {
  const routines = [routine('a', 'A', 'p1'), routine('b', 'B', 'p1'), routine('c', 'C', 'p1')];
  const plans = [plan('p1', routines)];
  const completed = [workout({ completedAt: day(-1), planId: 'p1', routineId: 'a' })];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('b');
  expect(suggestion?.plan?.id).toBe('p1');
});

test('wraps around to the first routine after the last one', () => {
  const routines = [routine('a', 'A', 'p1'), routine('b', 'B', 'p1')];
  const plans = [plan('p1', routines)];
  const completed = [workout({ completedAt: day(-1), planId: 'p1', routineId: 'b' })];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('a');
});

test('falls back to the weekday habit when no plan rotation applies', () => {
  const legs = routine('legs', 'Legs');
  // Two prior Mondays did "legs"; today is Monday.
  const completed = [
    workout({ completedAt: day(-7), routineId: 'legs' }),
    workout({ completedAt: day(-14), routineId: 'legs' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [legs], now: MON });
  expect(suggestion?.routine.id).toBe('legs');
});

test('falls back to the most recent routine when there is no weekday habit', () => {
  const push = routine('push', 'Push');
  // Only session is on a Tuesday, so no Monday habit exists for today (Monday).
  const completed = [workout({ completedAt: day(1), routineId: 'push' })];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [push], now: MON });
  expect(suggestion?.routine.id).toBe('push');
});

test('returns null when nothing ties to an existing routine', () => {
  const completed = [workout({ completedAt: day(-1) })]; // blank session, no routineId
  expect(suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [], now: MON })).toBeNull();
});

test('ignores a deleted plan and suggests from remaining history', () => {
  const push = routine('push', 'Push');
  const completed = [
    workout({ completedAt: day(-1), planId: 'gone', routineId: 'ghost' }),
    workout({ completedAt: day(-2), routineId: 'push' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [push], now: MON });
  expect(suggestion?.routine.id).toBe('push');
});

test('rotates a plan by recency, not index, after sessions are skipped', () => {
  const routines = [routine('a', 'A', 'p1'), routine('b', 'B', 'p1'), routine('c', 'C', 'p1')];
  const plans = [plan('p1', routines)];
  // Most recent is B (index-based rotation would jump to C), but A is the least
  // recently trained, so A is what is actually due.
  const completed = [
    workout({ completedAt: day(-1), planId: 'p1', routineId: 'b' }),
    workout({ completedAt: day(-3), planId: 'p1', routineId: 'c' }),
    workout({ completedAt: day(-5), planId: 'p1', routineId: 'a' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('a');
});

test('treats a never-trained plan routine as the most due', () => {
  const routines = [routine('a', 'A', 'p1'), routine('b', 'B', 'p1'), routine('c', 'C', 'p1')];
  const plans = [plan('p1', routines)];
  const completed = [
    workout({ completedAt: day(-1), planId: 'p1', routineId: 'a' }),
    workout({ completedAt: day(-3), planId: 'p1', routineId: 'c' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('b');
});

test('does not re-suggest a routine already trained today', () => {
  const routines = [routine('a', 'A', 'p1'), routine('b', 'B', 'p1')];
  const plans = [plan('p1', routines)];
  const completed = [workout({ completedAt: day(0), planId: 'p1', routineId: 'a' })];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('b');
});

test('cold-starts on the first plan routine when there is no history', () => {
  const routines = [routine('a', 'A', 'p1'), routine('b', 'B', 'p1')];
  const plans = [plan('p1', routines)];
  const suggestion = suggestNextWorkout({ completedWorkouts: [], plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('a');
  expect(suggestion?.plan?.id).toBe('p1');
});

test('weights by how overdue a routine is across plans, not the most recent plan', () => {
  const plans = [plan('p1', [routine('a', 'A', 'p1')]), plan('p2', [routine('x', 'X', 'p2')])];
  // p1 was trained most recently, but p2's routine is more overdue → suggest it.
  const completed = [
    workout({ completedAt: day(-1), planId: 'p1', routineId: 'a' }),
    workout({ completedAt: day(-5), planId: 'p2', routineId: 'x' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('x');
  expect(suggestion?.plan?.id).toBe('p2');
});

test('a never-trained routine in another plan wins over a recently trained one', () => {
  const plans = [plan('p1', [routine('a', 'A', 'p1')]), plan('p2', [routine('y', 'Y', 'p2')])];
  const completed = [workout({ completedAt: day(-1), planId: 'p1', routineId: 'a' })];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('y');
});

test('never re-suggests the just-finished routine (null when nothing else remains)', () => {
  const a = routine('a', 'A');
  const completed = [workout({ completedAt: day(0), routineId: 'a' })];
  expect(suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [a], now: MON })).toBeNull();
});

test('suggests a not-done-today routine over one finished today', () => {
  const completed = [workout({ completedAt: day(0), routineId: 'a' })];
  const suggestion = suggestNextWorkout({
    completedWorkouts: completed, plans: [], standaloneRoutines: [routine('a', 'A'), routine('b', 'B')], now: MON,
  });
  expect(suggestion?.routine.id).toBe('b');
});

test('returns null when every routine was already done today', () => {
  const plans = [plan('p1', [routine('a', 'A', 'p1'), routine('b', 'B', 'p1')])];
  const completed = [
    workout({ completedAt: day(0), planId: 'p1', routineId: 'a' }),
    workout({ completedAt: day(0, 11), planId: 'p1', routineId: 'b' }),
  ];
  expect(suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON })).toBeNull();
});

test('an overnight workout counts on its start day, not as done today', () => {
  const only = routine('a', 'A');
  const overnight = workout({
    routineId: 'a',
    startedAt: new Date(2026, 0, 4, 23, 30).getTime(),
    completedAt: new Date(2026, 0, 5, 0, 30).getTime(),
  });
  const suggestion = suggestNextWorkout({ completedWorkouts: [overnight], plans: [], standaloneRoutines: [only], now: MON });
  expect(suggestion?.routine.id).toBe('a');
});

test('cold-starts standalone-first when both standalone and plan exist', () => {
  const plans = [plan('p1', [routine('a', 'A', 'p1')])];
  const suggestion = suggestNextWorkout({ completedWorkouts: [], plans, standaloneRoutines: [routine('s', 'S')], now: MON });
  expect(suggestion?.routine.id).toBe('s');
});

function withMuscles(base: WorkoutRoutine, primaryMuscle: string): WorkoutRoutine {
  return { ...base, exercises: [{ name: `${primaryMuscle} move`, exerciseSnapshot: { name: `${primaryMuscle} move`, trackingType: 'weight-reps', primaryMuscle }, sets: [] }] };
}

function trained(routineId: string, completedAt: number, primaryMuscle: string, planId?: string): Workout {
  return workout({
    completedAt, routineId, planId,
    exercises: [{ id: `e-${completedAt}`, name: 'Move', exerciseSnapshot: { name: 'Move', trackingType: 'weight-reps', primaryMuscle }, sets: [{ id: 's', weight: '', reps: '', completed: true }] }],
  });
}

test('muscles trained yesterday push an equally due routine below one that is recovered', () => {
  const push = withMuscles(routine('push', 'Push'), 'Chest');
  const legs = withMuscles(routine('legs', 'Legs'), 'Quadriceps');
  const completed = [
    trained('push', day(-8), 'Chest'),
    trained('legs', day(-8, 11), 'Quadriceps'),
    // Yesterday's ad-hoc chest work (no routine) leaves chest recovering.
    { ...trained('none', day(-1), 'Chest'), routineId: undefined },
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [push, legs], now: MON });
  expect(suggestion?.routine.id).toBe('legs');
});

test('a weekday habit breaks a near tie in how due two routines are', () => {
  const a = routine('a', 'A');
  const b = routine('b', 'B');
  const completed = [
    workout({ completedAt: day(-14), routineId: 'b' }),
    workout({ completedAt: day(-7), routineId: 'b' }), // Mondays
    // Equally due (one full cadence each), but on weekend days; A also comes
    // first in definition order, so only the Monday habit can lift B.
    workout({ completedAt: day(-16), routineId: 'a' }),
    workout({ completedAt: day(-8), routineId: 'a' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [a, b], now: MON });
  expect(suggestion?.routine.id).toBe('b');
  expect(suggestion?.reasons?.some((reason) => reason.kind === 'weekday-habit')).toBe(true);
});

test('a plan abandoned while training elsewhere ranks below the active plan', () => {
  const old = plan('old', [routine('o', 'O', 'old')]);
  const current = plan('cur', [routine('c1', 'C1', 'cur'), routine('c2', 'C2', 'cur')]);
  const completed = [
    workout({ completedAt: day(-60), planId: 'old', routineId: 'o' }),
    workout({ completedAt: day(-4), planId: 'cur', routineId: 'c1' }),
    workout({ completedAt: day(-2), planId: 'cur', routineId: 'c2' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [old, current], standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('c1');
});

test('a routine passed over for many sessions is no longer treated as most due', () => {
  const used = routine('used', 'Used');
  const ignored = routine('ignored', 'Ignored');
  const completed = [-12, -10, -8, -6, -4, -2].map((offset) => workout({ completedAt: day(offset), routineId: 'used' }));
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans: [], standaloneRoutines: [ignored, used], now: MON });
  expect(suggestion?.routine.id).toBe('used');
});

test('imported sessions without a routine id count by routine name', () => {
  const plans = [plan('PPL', [routine('push', 'Push', 'PPL'), routine('pull', 'Pull', 'PPL')])];
  const completed = [
    workout({ completedAt: day(-3), name: 'PPL - Pull' }),
    workout({ completedAt: day(-1), name: 'push' }),
  ];
  const suggestion = suggestNextWorkout({ completedWorkouts: completed, plans, standaloneRoutines: [], now: MON });
  expect(suggestion?.routine.id).toBe('pull');
});
