/**
 * How each delete or replacement is put back. Every function starts from the data of now, so what changed
 * elsewhere since then stays, and a record that is there again under the same id is never overwritten.
 */
import { putBack } from '../data/uniqueById';
import { hasWorkToPreserve } from './workoutMutations';
import type {
  DailyMeasurementDefinition,
  DailyMeasurementEntry,
  PlansState,
  SettingsPreferences,
  Workout,
  WorkoutExercise,
  WorkoutPlan,
  WorkoutRoutine,
  WorkoutTypePreference,
} from '../types';

const ids = (items: readonly { id: string }[]): string[] => items.map((item) => item.id);
const same = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

export interface DeletedRoutine {
  routine: WorkoutRoutine;
  /** The plan it was in; absent for a standalone routine. */
  planId?: string;
  order: string[];
}

export function findDeletedRoutine(state: PlansState, routineId: string): DeletedRoutine | null {
  const plan = state.plans.find((item) => item.routines.some(({ id }) => id === routineId));
  const list = plan?.routines ?? state.standaloneRoutines;
  const routine = list.find((item) => item.id === routineId);
  return routine ? { routine, planId: plan?.id, order: ids(list) } : null;
}

/** A routine whose plan is gone comes back as a standalone one. */
export function restoreRoutine(state: PlansState, deleted: DeletedRoutine): PlansState {
  const { routine, planId, order } = deleted;
  if (findDeletedRoutine(state, routine.id)) return state;
  if (planId && state.plans.some((plan) => plan.id === planId)) {
    return {
      ...state,
      plans: state.plans.map((plan) =>
        plan.id === planId ? { ...plan, routines: putBack(plan.routines, [routine], order) } : plan,
      ),
    };
  }
  return {
    ...state,
    standaloneRoutines: putBack(
      state.standaloneRoutines,
      [planId ? { ...routine, planId: undefined } : routine],
      order,
    ),
  };
}

export interface DeletedPlan {
  plan: WorkoutPlan;
  order: string[];
  /** Its routines as the delete left them, standalone. */
  detached: WorkoutRoutine[];
}

/**
 * The plan takes back the routines that are still standalone. One edited since then keeps its edit, and one
 * that was moved to another plan or deleted stays so.
 */
export function restorePlan(state: PlansState, { plan, order, detached }: DeletedPlan): PlansState {
  if (state.plans.some((item) => item.id === plan.id)) return state;
  const standalone = new Map(state.standaloneRoutines.map((item) => [item.id, item]));
  const routines = plan.routines.flatMap((routine, index) => {
    const now = standalone.get(routine.id);
    if (!now) return [];
    return [same(now, detached[index]) ? routine : { ...now, planId: plan.id }];
  });
  const returned = new Set(ids(routines));
  return {
    plans: putBack(state.plans, [{ ...plan, routines }], order),
    standaloneRoutines: state.standaloneRoutines.filter((item) => !returned.has(item.id)),
  };
}

export interface ChangedExercise {
  before: WorkoutExercise;
  /** What took its place under the same id; absent when it was removed. */
  after?: WorkoutExercise;
  order: string[];
}

/** Something logged in `item` that it did not take over from the exercises `known`. */
function hasNewWork(item: WorkoutExercise, known: readonly WorkoutExercise[]): boolean {
  const inherited = <T extends object>(value: T, olds: readonly T[]): Partial<T> =>
    Object.fromEntries(
      Object.entries(value)
        .filter(([key, now]) => key !== 'id' && olds.some((old) => same(old[key as keyof T], now)))
        .map(([key]) => [key, key === 'weight' || key === 'reps' ? '' : undefined]),
    ) as Partial<T>;
  const sets = item.sets.map((set) => ({
    ...set,
    ...inherited(set, known.flatMap((old) => old.sets.filter(({ id }) => id === set.id))),
  }));
  return hasWorkToPreserve({ ...item, note: known.some(({ note }) => note === item.note) ? undefined : item.note, sets });
}

/**
 * Puts one exercise of a workout or draft back with its sets, note and group. When something was logged in its
 * replacement since then (a set, a note), that one stays too, right after it and under a new id.
 */
export function restoreExercise(
  exercises: readonly WorkoutExercise[],
  { before, after, order }: ChangedExercise,
  newId: string,
): WorkoutExercise[] {
  if (!after) return putBack(exercises, [before], order);
  if (!exercises.some((item) => item.id === after.id)) return putBack(exercises, [before], order);
  return exercises.flatMap((item) => {
    if (item.id !== after.id) return [item];
    return hasNewWork(item, [before, after]) ? [before, { ...item, id: newId }] : [before];
  });
}

export interface StartTime {
  startedAt: number;
  durationSeconds?: number;
}

/** Only while the start time is still the one the reset gave. */
export function restoreStartTime(workout: Workout, before: StartTime, resetAt: number): Workout {
  return workout.startedAt === resetAt
    ? { ...workout, startedAt: before.startedAt, durationSeconds: before.durationSeconds }
    : workout;
}

export interface DeletedMeasure {
  definition: DailyMeasurementDefinition;
  definitionOrder: string[];
  entries: DailyMeasurementEntry[];
  entryOrder: string[];
}

export function findDeletedMeasure(
  preferences: SettingsPreferences,
  definitionId: string,
): DeletedMeasure | null {
  const definition = preferences.dailyMeasurementDefinitions.find(({ id }) => id === definitionId);
  return definition
    ? {
        definition,
        definitionOrder: ids(preferences.dailyMeasurementDefinitions),
        entries: preferences.dailyMeasurementEntries.filter(
          (entry) => entry.definitionId === definitionId,
        ),
        entryOrder: ids(preferences.dailyMeasurementEntries),
      }
    : null;
}

export function restoreMeasure(
  current: SettingsPreferences,
  deleted: DeletedMeasure,
): Partial<SettingsPreferences> {
  return {
    dailyMeasurementDefinitions: putBack(
      current.dailyMeasurementDefinitions,
      [deleted.definition],
      deleted.definitionOrder,
    ),
    dailyMeasurementEntries: putBack(
      current.dailyMeasurementEntries,
      deleted.entries,
      deleted.entryOrder,
    ),
  };
}

/** A value recorded again for the same day since then wins. */
export function restoreMeasurement(
  entries: readonly DailyMeasurementEntry[],
  deleted: DailyMeasurementEntry,
  order: readonly string[],
): DailyMeasurementEntry[] {
  return entries.some(
    (entry) => entry.definitionId === deleted.definitionId && entry.date === deleted.date,
  )
    ? [...entries]
    : putBack(entries, [deleted], order);
}

/** Shows a hidden type again, as it was before the `edits` saved with the hide. What changed on it since then stays. */
export function unhideWorkoutType(
  types: readonly WorkoutTypePreference[],
  before: WorkoutTypePreference,
  edits: Partial<WorkoutTypePreference> = {},
): WorkoutTypePreference[] {
  const edited = Object.keys(edits) as (keyof WorkoutTypePreference)[];
  return types.map((type) =>
    type.id === before.id
      ? {
          ...type,
          ...Object.fromEntries(edited.filter((key) => same(type[key], edits[key])).map((key) => [key, before[key]])),
          hidden: before.hidden,
          hasReferencedData: before.hasReferencedData,
        }
      : type,
  );
}
