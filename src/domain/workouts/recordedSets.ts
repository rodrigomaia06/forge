import type { SetMeasurement, TrackingType, Workout, WorkoutSet } from '../../types';
import { effectiveTracking, isValidMeasurementValue, measurementsFor, measurementUnit, trackingFields } from '../exercises/tracking';
import { setTagPresentation } from './setPresentation';

export function isCompletedSet(set: WorkoutSet): boolean {
  return set.completed && (!set.sideCompletion || (set.sideCompletion.left && set.sideCompletion.right));
}

export function isCompletedWorkingSet(set: WorkoutSet): boolean {
  return isCompletedSet(set) && setTagPresentation(set.tag)?.label !== 'Warm Up';
}

/** Reads the fields recorded for this mode, preferring structured values over legacy strings. */
export function recordedMeasurements(mode: TrackingType, set: WorkoutSet): SetMeasurement[] {
  const recorded = measurementsFor(mode, set);
  const legacy = set.measurements?.length ? measurementsFor(mode, { ...set, measurements: undefined }) : recorded;
  return trackingFields[mode].flatMap((kind) => {
    const matches = recorded.filter((entry) => entry.kind === kind);
    if (matches.length > 1) return [];
    const entry = matches[0] ?? legacy.find((candidate) => candidate.kind === kind);
    if (
      !entry ||
      entry.unit !== measurementUnit[kind] ||
      !isValidMeasurementValue(kind, entry.value)
    ) return [];
    return [entry];
  });
}

/** Working-set external load × reps. Assistance and inferred bodyweight are excluded. */
export function computeWorkoutVolume(workout: Pick<Workout, 'exercises'>): number {
  let volume = 0;
  for (const exercise of workout.exercises) {
    if (exercise.offSession) continue;
    const mode = effectiveTracking(exercise);
    if (mode !== 'weight-reps' && mode !== 'weighted-bodyweight') continue;
    for (const set of exercise.sets) {
      if (!isCompletedWorkingSet(set)) continue;
      const measurements = recordedMeasurements(mode, set);
      const load = measurements.find(({ kind }) => kind === (mode === 'weight-reps' ? 'weight' : 'addedWeight'))?.value;
      const reps = measurements.find(({ kind }) => kind === 'reps')?.value;
      if (load !== undefined && reps !== undefined) volume += load * reps;
    }
  }
  return volume;
}
