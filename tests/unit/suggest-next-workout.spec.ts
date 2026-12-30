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
  expect(suggestion?.reason).toEqual({ kind: 'weekday' });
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

/** Replays a history: how often the suggestion made just before each session was the one the user then did. */
function hits(
  history: { id: string; at: number }[],
  { plans = [], standaloneRoutines = [], from = 0 }: { plans?: WorkoutPlan[]; standaloneRoutines?: WorkoutRoutine[]; from?: number },
): string {
  const sessions = history.map(({ id, at }) => workout({ routineId: id, startedAt: at, completedAt: at + 3600_000 }));
  const tested = sessions.slice(from);
  const right = tested.filter((session, index) => suggestNextWorkout({
    completedWorkouts: sessions.slice(0, from + index), plans, standaloneRoutines, now: new Date(session.startedAt),
  })?.routine.id === session.routineId);
  return `${right.length}/${tested.length}`;
}

const suggest = (history: { id: string; at: number }[], routines: { plans?: WorkoutPlan[]; standaloneRoutines?: WorkoutRoutine[] }, now: number) =>
  suggestNextWorkout({
    completedWorkouts: history.map(({ id, at }) => workout({ routineId: id, startedAt: at, completedAt: at + 3600_000 })),
    plans: routines.plans ?? [],
    standaloneRoutines: routines.standaloneRoutines ?? [],
    now: new Date(now),
  });

const PUSH_PULL = [
  plan('push', [routine('shoulder', 'Shoulder', 'push'), routine('chest', 'Chest', 'push')]),
  plan('pull', [routine('extension', 'Extension', 'pull'), routine('curl', 'Curl', 'pull')]),
];
const CYCLE = ['shoulder', 'extension', 'chest', 'curl'];
/** Four sessions a week, alternating two plans. */
const cycle = (count: number, start = 0) =>
  Array.from({ length: count }, (_, i) => ({ id: CYCLE[i % 4], at: day(start + Math.floor(i / 4) * 7 + [0, 1, 3, 5][i % 4], 17) }));

test('learns an order that alternates between plans', () => {
  expect(hits(cycle(40), { plans: PUSH_PULL, from: 8 })).toBe('32/32');
});

test('stops suggesting a routine the user dropped', () => {
  const boxing = routine('boxing', 'Boxing');
  const before = [0, 1, 2].map((week) => ({ id: 'boxing', at: day(week * 7 + 2, 17) }));
  const history = [...cycle(12), ...before].sort((a, b) => a.at - b.at).concat(cycle(16, 21));
  const options = { plans: PUSH_PULL, standaloneRoutines: [boxing] };
  expect(hits(history, { ...options, from: 16 })).toBe('15/15');
});

test('picks up where the user left off after a holiday of any length', () => {
  // Every other day, so no routine owns a weekday and only the order can tell.
  const history = Array.from({ length: 24 }, (_, i) => ({ id: CYCLE[i % 4], at: day(i * 2, 17) }));
  const last = history[history.length - 1].at;
  for (const days of [3, 10, 30, 90]) {
    expect(suggest(history, { plans: PUSH_PULL }, last + days * 86_400_000)?.routine.id, `${days} days`).toBe('shoulder');
  }
});

test('separates a morning routine from an evening one', () => {
  const standaloneRoutines = [routine('run', 'Run'), routine('gym', 'Gym')];
  const history = Array.from({ length: 28 }, (_, i) => [{ id: 'run', at: day(i, 8) }, { id: 'gym', at: day(i, 19) }]).flat();
  expect(suggest(history, { standaloneRoutines }, day(28, 7))?.routine.id).toBe('run');
  // The run was skipped today: in the evening the gym is still the one.
  expect(suggest(history, { standaloneRoutines }, day(28, 19))?.routine.id).toBe('gym');
});

test('keeps the order of a plan when another workout comes in between', () => {
  const plans = [plan('gym', [routine('a', 'A', 'gym'), routine('b', 'B', 'gym')])];
  const history = Array.from({ length: 30 }, (_, i) => [
    { id: 'run', at: day(i, 7) },
    ...(i % 2 ? [] : [{ id: i % 4 ? 'b' : 'a', at: day(i, 18) }]),
  ]).flat();
  expect(hits(history, { plans, standaloneRoutines: [routine('run', 'Run')], from: 9 })).toBe('36/36');
});

test('follows the user to a new plan', () => {
  const old = plan('old', ['x', 'y', 'z'].map((id) => routine(id, id, 'old')));
  const created = day(59, 20);
  const fresh = { ...plan('new', ['a', 'b', 'c'].map((id) => ({ ...routine(id, id, 'new'), createdAt: created }))), createdAt: created };
  const history = [
    ...Array.from({ length: 30 }, (_, i) => ({ id: 'xyz'[i % 3], at: day(i * 2, 18) })),
    ...Array.from({ length: 9 }, (_, i) => ({ id: 'abc'[i % 3], at: day(60 + i * 2, 18) })),
  ];
  expect(hits(history, { plans: [old, fresh], from: 30 })).toBe('9/9');
});

test('ignores today\'s habits once the user has trained, and gives no weekday or time reason', () => {
  const history = cycle(25);
  const suggestion = suggest(history, { plans: PUSH_PULL }, history[24].at + 2 * 3600_000);
  expect(suggestion?.routine.id).toBe('extension');
  expect(suggestion?.reason).toEqual({ kind: 'sequence', previous: 'Shoulder' });
});

test('a workout imported without a time does not teach a time of day', () => {
  const standaloneRoutines = [routine('a', 'A'), routine('b', 'B')];
  const imported = Array.from({ length: 6 }, (_, i) => workout({
    routineId: 'b', startedAt: day(i * 3, 12), completedAt: day(i * 3, 13),
    importSource: { source: 'strong', sessionKey: `${i}`, fingerprint: `${i}`, dateOnly: true },
  }));
  const suggestion = suggestNextWorkout({ completedWorkouts: imported, plans: [], standaloneRoutines, now: new Date(day(20, 12)) });
  expect(suggestion?.reason.kind).not.toBe('time');
});

test('explains a suggestion with one fact from the history', () => {
  const a = routine('a', 'A');
  const b = routine('b', 'B');
  expect(suggest([], { standaloneRoutines: [a] }, day(0))?.reason).toEqual({ kind: 'new' });
  expect(suggest([{ id: 'a', at: day(-3, 23) }], { standaloneRoutines: [a] }, day(0, 6))?.reason).toEqual({ kind: 'due', days: 3 });
  const mornings = [...[1, 3, 4, 8, 9, 12].map((i) => ({ id: 'a', at: day(-i, 7) })), ...[2, 5, 6, 10, 11, 13].map((i) => ({ id: 'b', at: day(-i, 19) }))]
    .sort((x, y) => x.at - y.at);
  expect(suggest(mornings, { standaloneRoutines: [a, b] }, day(0, 7))).toMatchObject({ routine: { id: 'a' }, reason: { kind: 'time' } });
});
