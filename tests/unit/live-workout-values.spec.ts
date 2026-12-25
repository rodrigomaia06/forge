import { expect, test } from '@playwright/test';
import { updateMeasurement } from '../../src/domain/exercises/tracking';
import { workoutFinishSummary } from '../../src/domain/workouts/finishWorkout';
import { exercisesWithAddedPrevious, exercisesWithHistoricalPrevious, routineExercisesWithNextSessionTargets } from '../../src/domain/workouts/nextSessionTargets';
import { rangeEntryValues } from '../../src/domain/workouts/rangeEntry';
import { copyRoutineExercises, setWorkoutStartedAt, updateWorkoutSet } from '../../src/state/workoutMutations';
import type { SetMeasurement, WorkoutRoutine, Workout, WorkoutExercise, WorkoutSet } from '../../src/types';

let ids = 0;
const wr = (weight: number, reps: number, over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `set-${++ids}`,
  weight: String(weight),
  reps: String(reps),
  completed: true,
  measurements: [
    { id: `m-${++ids}`, kind: 'weight', unit: 'kg', value: weight },
    { id: `m-${++ids}`, kind: 'reps', unit: 'count', value: reps },
  ] as SetMeasurement[],
  ...over,
});
const bench = (sets: WorkoutSet[]): WorkoutExercise => ({
  id: `ex-${++ids}`, exerciseId: 'bench-press', name: 'Bench Press', trackingType: 'weight-reps', sets,
});
const workout = (id: string, exercises: WorkoutExercise[], completedAt: number | null = 2000): Workout => ({
  id, name: id, type: 'Strength', startedAt: 1000, completedAt, note: '', exercises,
});

test('L2 previous column matches working sets in order when last session had warm-ups', () => {
  const history = workout('old', [bench([
    wr(40, 5, { tag: 'Warm Up' }),
    wr(60, 5, { tag: 'Warm Up' }),
    wr(100, 5),
    wr(105, 5),
    wr(110, 5),
  ])]);
  const upcoming = bench([
    { id: 'n1', weight: '', reps: '', completed: false },
    { id: 'n2', weight: '', reps: '', completed: false },
    { id: 'n3', weight: '', reps: '', completed: false },
  ]);
  const [result] = exercisesWithAddedPrevious([upcoming], [history]);
  const weights = result.sets.map((set) => set.previousMeasurements?.find((m) => m.kind === 'weight')?.value);
  expect(weights).toEqual([100, 105, 110]);
});

const firstWeight = (set: WorkoutSet) => set.previousMeasurements?.find((m) => m.kind === 'weight')?.value;

test('L2 History previous aligns working sets and leaves warm-up rows blank', () => {
  const shape = () => [wr(40, 5, { tag: 'Warm Up' }), wr(60, 5, { tag: 'Warm Up' }), wr(100, 5), wr(105, 5), wr(110, 5)];
  const prior = workout('prior', [bench(shape())], 2000);
  const viewed = { ...workout('viewed', [bench(shape())], 4000), startedAt: 3000 };
  const [result] = exercisesWithHistoricalPrevious(viewed, [prior, viewed]);
  expect(result.sets.map(firstWeight)).toEqual([undefined, undefined, 100, 105, 110]);
});

test('L2 previous skips warm-up rows of the upcoming sets', () => {
  const history = workout('old', [bench([wr(40, 5, { tag: 'Warm Up' }), wr(100, 5), wr(105, 5)])]);
  const upcoming = bench([
    { id: 'w', weight: '', reps: '', completed: false, tag: 'Warm Up' },
    { id: 'a', weight: '', reps: '', completed: false },
    { id: 'b', weight: '', reps: '', completed: false },
  ]);
  const [result] = exercisesWithAddedPrevious([upcoming], [history]);
  expect(result.sets.map(firstWeight)).toEqual([undefined, 100, 105]);
});

test('L2 next-session targets align with working sets when the last session had warm-ups', () => {
  const target = (set: WorkoutSet, value: number): WorkoutSet => ({
    ...set, targets: [{ id: `t-${set.id}`, kind: 'weight', unit: 'kg', minValue: value }],
  });
  const history = workout('old', [bench([
    wr(40, 5, { tag: 'Warm Up' }), wr(60, 5, { tag: 'Warm Up' }),
    target(wr(100, 5), 102.5), target(wr(105, 5), 107.5), target(wr(110, 5), 112.5),
  ])]);
  const routine: WorkoutRoutine = {
    id: 'r', name: 'r', type: 'Strength', createdAt: 0, updatedAt: 0,
    exercises: [{ id: 'e', exerciseId: 'bench-press', name: 'Bench Press', trackingType: 'weight-reps', sets: [
      { id: 'a', weight: '', reps: '' }, { id: 'b', weight: '', reps: '' }, { id: 'c', weight: '', reps: '' },
    ] }],
  };
  const [result] = routineExercisesWithNextSessionTargets(routine, [history]);
  const mins = result.sets?.map((set) => set.plannedTargets?.find((t) => t.kind === 'weight')?.minValue);
  expect(mins).toEqual([102.5, 107.5, 112.5]);
});

test('L5 clearing every value of a completed live set un-completes it, a partial clear keeps it', () => {
  const clear = (kinds: Array<'reps' | 'weight'>) => {
    let set = wr(100, 5);
    const exercise = bench([set]);
    let live: Workout | null = workout('live', [exercise], null);
    for (const kind of kinds) {
      live = updateWorkoutSet(live, exercise.id, set.id, {
        [kind]: '',
        measurements: updateMeasurement(set, kind, ''),
      });
      set = live!.exercises[0].sets[0];
    }
    return live!;
  };
  expect(workoutFinishSummary(clear(['reps', 'weight'])).incomplete).toBe(1);
  expect(clear(['reps', 'weight']).exercises[0].sets[0].completed).toBe(false);
  expect(workoutFinishSummary(clear(['reps'])).incomplete).toBe(0);
  // A unilateral set drops both sides, so the finish summary and the row agree.
  const uni = wr(100, 5, { sideCompletion: { left: true, right: true } });
  const uniExercise = bench([uni]);
  const cleared = updateWorkoutSet(workout('live', [uniExercise], null), uniExercise.id, uni.id, {
    reps: '', weight: '', measurements: [],
  })!;
  expect(cleared.exercises[0].sets[0].sideCompletion).toEqual({ left: false, right: false });
  expect(workoutFinishSummary(cleared).incomplete).toBe(1);
  expect(clear(['reps']).exercises[0].sets[0].completed).toBe(true);
});

test('P4 routine rep interval typed as 12-8 is stored sorted as 8-12', () => {
  expect(rangeEntryValues('12-8', 'reps')).toEqual([8, 12]);
});

test('L7 workout start time cannot be later than now', () => {
  const live = workout('live', [], null);
  expect(setWorkoutStartedAt(live, 9000, 5000).startedAt).toBe(5000);
  expect(setWorkoutStartedAt(live, 3000, 5000).startedAt).toBe(3000);
});

test('P1 duplicated routine exercises and sets get fresh ids', () => {
  const source = [{ id: 'e1', name: 'Bench', sets: [{ id: 's1', weight: '', reps: '' }] }];
  const [copy] = copyRoutineExercises(source);
  expect(copy.id).toBeTruthy();
  expect(copy.id).not.toBe('e1');
  expect(copy.sets?.[0].id).toBeTruthy();
  expect(copy.sets?.[0].id).not.toBe('s1');
});
