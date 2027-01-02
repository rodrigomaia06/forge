import type { PlansState, SettingsPreferences, WorkoutState } from '../types';
import type { ExerciseCatalogItem } from './exerciseCatalog';
import type { ImportSelectionKey } from './importSelection';
import type { DataTransferCategory, DataTransferSelection, ForgeDataTransfer } from './transferFormat';

/**
 * What the review of a `.forge` file shows. The import matches records by id, content, name or day, depending on
 * their kind, so the review never matches them itself: it compares the device with the result of the import's own
 * merge, which each repository computes without writing it.
 */
export type TransferState = {
  settings: SettingsPreferences;
  plans: PlansState;
  workouts: WorkoutState;
  exercises: ExerciseCatalogItem[];
};

export type DataTransferCategorySummary = {
  available: number;
  newRecords: number;
  existingRecords: number;
  /** Only present for Plans & routines, whose parent/child hierarchy matters. */
  planCount?: number;
  routineCount?: number;
};

export type ImportReview = {
  categories: Record<DataTransferCategory, DataTransferCategorySummary>;
  /**
   * How many records each item of the file adds, by item id. A plan counts its routines and a measure its
   * measurements, so an item on the device can still add some.
   */
  newByItem: Record<ImportSelectionKey, Map<string, number>>;
};

type WithId = { id: string };
const routinesOf = (plans: PlansState) => [...plans.plans.flatMap((plan) => plan.routines), ...plans.standaloneRoutines];

export function reviewImport(
  current: TransferState,
  merged: TransferState,
  incoming: ForgeDataTransfer,
  selection: DataTransferSelection,
  /** The counts the import reports after it. */
  added: Record<DataTransferCategory, number>,
): ImportReview {
  const summary = (key: DataTransferCategory, inFile: number): DataTransferCategorySummary => {
    const available = selection[key] ? inFile : 0;
    return { available, newRecords: added[key], existingRecords: available - added[key] };
  };
  /** Counts the records the import added, among those of one kind. */
  const counter = (records: (state: TransferState) => readonly WithId[]) => {
    const before = new Set(records(current).map(({ id }) => id));
    const fresh = new Set(records(merged).map(({ id }) => id).filter((id) => !before.has(id)));
    return (items: readonly WithId[]) => items.filter(({ id }) => fresh.has(id)).length;
  };
  const byItem = <T extends WithId>(items: readonly T[], count: (item: T) => number) =>
    new Map(items.map((item) => [item.id, count(item)]));
  const newWorkouts = counter(({ workouts }) => workouts.completedWorkouts);
  const newPlans = counter(({ plans }) => plans.plans);
  const newRoutines = counter(({ plans }) => routinesOf(plans));
  const newExercises = counter(({ exercises }) => exercises);
  const newTypes = counter(({ settings }) => settings.workoutTypes);
  const newMeasures = counter(({ settings }) => settings.dailyMeasurementDefinitions);
  const newEntries = counter(({ settings }) => settings.dailyMeasurementEntries);

  const { plans, standaloneRoutines } = incoming.plans;
  const { workoutTypes, dailyMeasurementDefinitions: measures, dailyMeasurementEntries: entries } = incoming.settings;
  const routineCount = routinesOf(incoming.plans).length;
  return {
    categories: {
      workouts: summary('workouts', incoming.workouts.completedWorkouts.length),
      plans: {
        ...summary('plans', plans.length + routineCount),
        ...(selection.plans ? { planCount: plans.length, routineCount } : {}),
      },
      exercises: summary('exercises', incoming.customExercises.length),
      workoutTypes: summary('workoutTypes', workoutTypes.length),
      measurements: summary('measurements', measures.length + entries.length),
    },
    newByItem: {
      workouts: byItem(incoming.workouts.completedWorkouts, (workout) => newWorkouts([workout])),
      plans: byItem(plans, (plan) => newPlans([plan]) + newRoutines(plan.routines)),
      routines: byItem(standaloneRoutines, (routine) => newRoutines([routine])),
      exercises: byItem(incoming.customExercises, (exercise) => newExercises([exercise])),
      workoutTypes: byItem(workoutTypes, (type) => newTypes([type])),
      measurements: byItem(measures, (measure) =>
        newMeasures([measure]) + newEntries(entries.filter(({ definitionId }) => definitionId === measure.id))),
    },
  };
}
