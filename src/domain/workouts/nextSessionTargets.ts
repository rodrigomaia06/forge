import { effectiveTracking, measurementText, previousMeasurementSummary, trackingFields } from '../exercises/tracking';
import { setTagPresentation } from './setPresentation';
import { isCompletedWorkingSet, recordedMeasurements } from './recordedSets';
import type { SetMeasurement, SetMeasurementKind, SetTarget, Workout, WorkoutExercise, WorkoutExerciseInput, WorkoutRoutine, WorkoutSet, WorkoutSetInput } from '../../types';

/**
 * Fills each set's `previous` for a completed workout being viewed in history,
 * derived live from the most recent earlier session of the same exercise. Live
 * workouts capture `previous` at start, but imported/legacy sessions never did —
 * computing it here keeps the History "Previous" column accurate for every
 * workout without a data backfill, matching by exercise id (name as a fallback).
 */
export function exercisesWithHistoricalPrevious(
  workout: Workout,
  completedWorkouts: readonly Workout[],
): WorkoutExercise[] {
  const priorHistory = completedWorkouts
    // An off-session workout never seeds "previous" values (see `excludeFromTargets`).
    .filter((candidate) => candidate.completedAt !== null && candidate.id !== workout.id && !candidate.excludeFromTargets && completedAt(candidate) < completedAt(workout))
    .sort((left, right) => completedAt(right) - completedAt(left));
  if (!priorHistory.length) return workout.exercises;
  return workout.exercises.map((exercise) => {
    const previous = previousForExercise(exercise, priorHistory, workout.exercises);
    return {
      ...exercise,
      sets: exercise.sets.map((set, index) => withPreviousSessionData(set, previous[index])),
    };
  });
}

/**
 * Fills each set's `previous` for exercises just added to an in-progress workout,
 * derived from the most recent earlier session of the same movement (matched by
 * exercise id, name as a fallback) — so an ad-hoc add shows the same "previous"
 * a routine-started exercise would, including sessions logged under other routines.
 */
export function exercisesWithAddedPrevious(
  exercises: readonly WorkoutExercise[],
  completedWorkouts: readonly Workout[],
): WorkoutExercise[] {
  const history = completedWorkouts
    .filter((workout) => workout.completedAt !== null && !workout.excludeFromTargets)
    .sort((left, right) => completedAt(right) - completedAt(left));
  if (!history.length) return exercises as WorkoutExercise[];
  return exercises.map((exercise) => {
    const previous = previousForExercise(exercise, history, exercises);
    if (!previous.some(Boolean)) return exercise;
    return {
      ...exercise,
      sets: exercise.sets.map((set, index) => withPreviousSessionData(set, previous[index])),
    };
  });
}

/**
 * Fills `previous` only for the trailing `addedCount` exercises of a workout —
 * the ones just appended — leaving earlier exercises (and any values they
 * already captured) untouched. Shared by every add-exercise path so a removed
 * and re-added movement gets its last-session values back.
 */
export function withPreviousForAppended(
  exercises: readonly WorkoutExercise[],
  addedCount: number,
  completedWorkouts: readonly Workout[],
): WorkoutExercise[] {
  if (addedCount <= 0) return exercises as WorkoutExercise[];
  const head = exercises.slice(0, exercises.length - addedCount);
  const filled = exercisesWithAddedPrevious(exercises, completedWorkouts).slice(-addedCount);
  return [...head, ...filled];
}

/**
 * Recomputes `previous` for one exercise whose movement changed (Replace
 * exercise): the old movement's values are dropped, then refilled from the
 * replacement's own history. Other exercises are returned unchanged.
 */
export function withPreviousRefreshed(
  exercises: readonly WorkoutExercise[],
  exerciseId: string,
  completedWorkouts: readonly Workout[],
): WorkoutExercise[] {
  const cleared = exercises.map((exercise) => exercise.id === exerciseId
    ? { ...exercise, sets: exercise.sets.map(({ previous: _previous, previousMeasurements: _measurements, ...set }) => set) }
    : exercise);
  const filled = exercisesWithAddedPrevious(cleared, completedWorkouts);
  return cleared.map((exercise, index) => (exercise.id === exerciseId ? filled[index] : exercises[index]));
}

/**
 * Builds the next live-workout snapshot for a routine.
 *
 * A next-session target belongs to the completed workout that authored it. It
 * applies once: the next run uses the latest completed workout for this
 * routine, while the following run reads the just-completed workout instead.
 * Routine intervals stay intact for fields without a next-session override.
 */
export function routineExercisesWithNextSessionTargets(
  routine: WorkoutRoutine,
  completedWorkouts: readonly Workout[],
): WorkoutExerciseInput[] {
  const history = completedWorkouts
    .filter((workout) => workout.completedAt !== null && !workout.excludeFromTargets)
    .sort((left, right) => completedAt(right) - completedAt(left));
  if (!history.length) return routine.exercises;

  return routine.exercises.map((exercise) => {
    const trackingType = effectiveTracking(exercise);
    // Match by the movement itself, not by which routine authored the session,
    // so "previous" reflects the last time this exercise was actually done —
    // including workouts imported from JSON or logged under another routine.
    // The next-session target may progress from an off-session effort, but the
    // greyed "previous" placeholder must ignore off-session work — so the two
    // are sourced separately.
    const targetSets = latestTargetSets(exercise, history, routine.exercises);
    const previous = previousForExercise(exercise, history, routine.exercises);
    if (!targetSets && !previous.some(Boolean)) return exercise;
    return {
      ...exercise,
      sets: (exercise.sets ?? []).map((set, index) =>
        withPreviousSessionData(
          withNextSessionTargets(set, targetSets?.[index], trackingType),
          previous[index],
        ),
      ),
    };
  });
}

function latestTargetSets(
  exercise: WorkoutExerciseInput,
  workoutsNewestFirst: readonly Workout[],
  list: readonly WorkoutExerciseInput[],
): Array<WorkoutSet | undefined> | undefined {
  const ordinal = occurrence(list, exercise);
  for (const workout of workoutsNewestFirst) {
    const match = workout.exercises.filter(
      (candidate) => sameMovement(exercise, candidate) && effectiveTracking(candidate) === effectiveTracking(exercise),
    )[ordinal];
    if (match) return alignToWorkingSets(exercise.sets ?? [], match.sets);
  }
  return undefined;
}

function isWarmUp(set: { tag?: string }): boolean {
  return setTagPresentation(set.tag)?.label === 'Warm Up';
}

/**
 * For each target set, the source set at the same working-set position.
 * Warm-ups are not part of that order: a warm-up target gets none, and the
 * source's warm-ups are skipped.
 */
function alignToWorkingSets<T extends { tag?: string }>(
  targetSets: readonly { tag?: string }[],
  sourceSets: readonly T[],
): Array<T | undefined> {
  const working = sourceSets.filter((set) => !isWarmUp(set));
  let ordinal = 0;
  return targetSets.map((target) => (isWarmUp(target) ? undefined : working[ordinal++]));
}

function previousForExercise(
  exercise: WorkoutExerciseInput,
  workoutsNewestFirst: readonly Workout[],
  list: readonly WorkoutExerciseInput[],
): Array<SetMeasurement[] | undefined> {
  const size = exercise.sets?.length ?? 0;
  const result = Array<SetMeasurement[] | undefined>(size).fill(undefined);
  if (!size) return result;
  const mode = effectiveTracking(exercise);
  const ordinal = occurrence(list, exercise);
  // Distinct blocks keep their occurrence even when the matched mode changes.
  const movementOrdinal = list.slice(0, list.indexOf(exercise)).filter((item) => sameMovement(item, exercise)).length;
  let unfilled = (exercise.sets ?? []).filter((set) => !isWarmUp(set)).length;
  for (const sameMode of [true, false]) {
    for (const workout of workoutsNewestFirst) {
      const blocks = workout.exercises.filter((candidate) => sameMovement(exercise, candidate));
      const match = sameMode
        ? blocks.filter((candidate) => effectiveTracking(candidate) === mode)[ordinal]
        : blocks[movementOrdinal];
      if (!match || match.offSession) continue;
      const sourceMode = effectiveTracking(match);
      if (!sameMode && sourceMode === mode) continue;
      const sharedFields = trackingFields[mode].filter((kind) =>
        kind !== 'addedWeight' || sourceMode.startsWith('assisted') === mode.startsWith('assisted'),
      );
      // Fill the original set slot rather than shifting later sets past an incomplete one.
      const aligned = alignToWorkingSets(exercise.sets ?? [], match.sets);
      for (let index = 0; index < size; index += 1) {
        const set = aligned[index];
        if (!set || result[index] || !isCompletedWorkingSet(set)) continue;
        const measurements = recordedMeasurements(sourceMode, set).filter((entry) => sharedFields.includes(entry.kind));
        if (!measurements.length) continue;
        result[index] = measurements;
        unfilled -= 1;
      }
      if (!unfilled) return result;
    }
  }
  return result;
}

function withPreviousSessionData<T extends WorkoutSetInput>(
  set: T,
  measurements: SetMeasurement[] | undefined,
): T {
  if (!measurements) return set;
  const previous = previousMeasurementSummary({ previousMeasurements: measurements }, 'metric');
  return { ...set, previous, previousMeasurements: measurements };
}

function completedAt(workout: Workout): number {
  return workout.completedAt ?? workout.startedAt;
}

function sameExerciseName(left: string, right: string): boolean {
  return left.trim().localeCompare(right.trim(), undefined, { sensitivity: 'accent' }) === 0;
}

function withNextSessionTargets(
  routineSet: WorkoutSetInput,
  previousSet: WorkoutSet | undefined,
  trackingType: WorkoutExerciseInput['trackingType'],
): WorkoutSetInput {
  if (!previousSet) return routineSet;
  const overrides = nextSessionTargets(previousSet, trackingType);
  if (!overrides.length) return routineSet;

  const overriddenKinds = new Set(overrides.map((target) => target.kind));
  const plannedTargets = [
    ...(routineSet.plannedTargets ?? []).filter((target) => !overriddenKinds.has(target.kind)),
    ...overrides.map((target) => ({
      ...target,
      // A routine set can be reused, so this generated snapshot target must
      // not borrow an ID from history or alter its persisted interval.
      id: `${routineSet.id ?? 'routine-set'}-next-${target.kind}`,
    })),
  ];
  return { ...routineSet, plannedTargets };
}

function nextSessionTargets(
  set: WorkoutSet,
  trackingType: WorkoutExerciseInput['trackingType'],
): SetTarget[] {
  const permitted = new Set<SetMeasurementKind>(trackingFields[trackingType ?? 'weight-reps']);
  const explicit = (set.targets ?? []).filter((target) => permitted.has(target.kind) && target.minValue !== undefined);
  const coveredKinds = new Set(explicit.map((target) => target.kind));
  const legacyCandidates = [
    legacyTarget(set.id, 'reps', set.targetReps),
    legacyTarget(set.id, 'weight', set.targetWeight),
  ];
  const legacy: SetTarget[] = [];
  for (const target of legacyCandidates) {
    if (target && permitted.has(target.kind) && !coveredKinds.has(target.kind)) legacy.push(target);
  }
  return [...explicit, ...legacy];
}

function legacyTarget(setId: string, kind: 'reps' | 'weight', text: string | undefined): SetTarget | null {
  if (!text?.trim()) return null;
  const values = text.split(/[-–—]/).map((part) => Number(part.trim())).filter(Number.isFinite);
  if (!values.length) return null;
  return {
    id: `${setId}-legacy-next-${kind}`,
    kind,
    unit: kind === 'reps' ? 'count' : 'kg',
    minValue: values[0],
    maxValue: values[1] ?? values[0],
  };
}

function sameMovement(left: WorkoutExerciseInput, right: WorkoutExerciseInput): boolean {
  const leftId = left.exerciseId ?? left.exerciseSnapshot?.id;
  const rightId = right.exerciseId ?? right.exerciseSnapshot?.id;
  return leftId && rightId ? leftId === rightId : sameExerciseName(left.name, right.name);
}
function occurrence(list: readonly WorkoutExerciseInput[], exercise: WorkoutExerciseInput): number {
  const position = list.indexOf(exercise);
  return list
    .slice(0, position)
    .filter(
      (item) =>
        sameMovement(item, exercise) && effectiveTracking(item) === effectiveTracking(exercise),
    ).length;
}
