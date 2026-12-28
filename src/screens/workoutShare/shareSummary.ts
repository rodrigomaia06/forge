import {
  displayMeasurementUnit,
  effectiveTracking,
  measurementDisplay,
  trackingFields,
} from '../../domain/exercises/tracking';
import { currentTranslate, type Translate } from '../../i18n/translate';
import { isCompletedSet, isCompletedWorkingSet, recordedMeasurements } from '../../domain/workouts/recordedSets';
import { setTagPresentation } from '../../domain/workouts/setPresentation';
import type {
  SetMeasurementKind,
  TrackingType,
  UnitsPreference,
  Workout,
  WorkoutSet,
} from '../../types';

export type ShareDetailLevel = 'compact' | 'standard' | 'detailed';

export function shareDetailLevels(t: Translate): readonly { value: ShareDetailLevel; label: string }[] {
  return (['compact', 'standard', 'detailed'] as const).map((value) => ({ value, label: t(`share.${value}`) }));
}

export const DEFAULT_SHARE_DETAIL_LEVEL: ShareDetailLevel = 'standard';

/** Keeps the image a sensible length; the card says how many were left out. */
export const SHARE_MAX_EXERCISES = 12;
export const SHARE_MAX_SETS_PER_EXERCISE = 10;

export type ShareSet = { key: string; label: string; values: string };
export type ShareExercise = {
  key: string;
  name: string;
  setCount: number;
  bestSet: string | null;
  sets: ShareSet[];
  hiddenSets: number;
};

/** Converted imperial weights (220.462 lb) read as at most one decimal (220.5 lb). */
function roundImperial(text: string, kind: SetMeasurementKind, units: UnitsPreference): string {
  const number = Number(text);
  if (units !== 'imperial' || (kind !== 'weight' && kind !== 'addedWeight') || !text) return text;
  return Number.isFinite(number) ? String(Number(number.toFixed(1))) : text;
}

/** One value with its unit, e.g. `80 kg`, `+20 kg`, `5 km`, `12 reps`, `01:30`. */
function valueText(
  set: WorkoutSet,
  kind: SetMeasurementKind,
  mode: TrackingType,
  units: UnitsPreference,
): string {
  const text = roundImperial(measurementDisplay(set, kind, units), kind, units);
  if (!text) return '';
  if (kind === 'duration') return text;
  if (kind === 'reps') return currentTranslate()('share.reps', { count: Number(text), value: text });
  const unit = displayMeasurementUnit(kind, units);
  if (kind === 'addedWeight' && Number(text) !== 0)
    return `${mode.startsWith('assisted') ? '−' : '+'}${text} ${unit}`;
  return `${text} ${unit}`;
}

/** The recorded fields for the exercise's tracking mode, joined like `80 kg × 8 reps`. */
export function formatShareSetValues(
  set: WorkoutSet,
  mode: TrackingType,
  units: UnitsPreference,
): string {
  const recorded = new Set(recordedMeasurements(mode, set).map(({ kind }) => kind));
  const parts = trackingFields[mode]
    .filter((kind) => recorded.has(kind))
    .map((kind) => valueText(set, kind, mode, units))
    .filter(Boolean);
  return parts.length ? parts.join(' × ') : currentTranslate()('share.notRecorded');
}

// Which field decides the best set, first match wins; assistance is better when lower.
const BEST_SET_FIELDS: readonly SetMeasurementKind[] = [
  'weight',
  'addedWeight',
  'distance',
  'duration',
  'reps',
];

function bestSetOf(sets: WorkoutSet[], mode: TrackingType): WorkoutSet | undefined {
  const fields = trackingFields[mode];
  const deciding = BEST_SET_FIELDS.filter((kind) => fields.includes(kind));
  const direction = mode.startsWith('assisted') ? -1 : 1;
  const rank = (set: WorkoutSet): number[] => {
    const measured = recordedMeasurements(mode, set);
    return deciding.map(
      (kind, index) =>
        (measured.find((entry) => entry.kind === kind)?.value ?? 0) *
        // Assistance is better lower; at equal distance the shorter time is better.
        (index === 0 ? direction : mode === 'distance-duration' && kind === 'duration' ? -1 : 1),
    );
  };
  let best: WorkoutSet | undefined;
  let bestRank: number[] = [];
  for (const set of sets) {
    if (!recordedMeasurements(mode, set).length) continue;
    const candidate = rank(set);
    const better =
      !best ||
      candidate.some((value, index) => {
        const earlier = candidate.slice(0, index).every((prior, i) => prior === bestRank[i]);
        return earlier && value > bestRank[index];
      });
    if (better) {
      best = set;
      bestRank = candidate;
    }
  }
  return best;
}

export function shareExercises(workout: Workout, units: UnitsPreference): ShareExercise[] {
  return workout.exercises.map((exercise) => {
    const mode = effectiveTracking(exercise);
    const best = bestSetOf(exercise.sets.filter(isCompletedWorkingSet), mode);
    // Unticked sets are not part of the card; completed warm-ups stay, marked by their letter.
    const performed = exercise.sets.filter(isCompletedSet);
    const shown = performed.slice(0, SHARE_MAX_SETS_PER_EXERCISE);
    return {
      key: exercise.id,
      name: exercise.name,
      setCount: exercise.sets.filter(isCompletedWorkingSet).length,
      bestSet: best ? formatShareSetValues(best, mode, units) : null,
      sets: shown.map((set, index) => ({
        key: set.id,
        label: setTagPresentation(set.tag)?.letter ?? String(index + 1),
        values: formatShareSetValues(set, mode, units),
      })),
      hiddenSets: performed.length - shown.length,
    };
  });
}

export function shareTotals(workout: Workout) {
  return { exerciseCount: workout.exercises.length, setCount: workout.exercises.reduce((total, exercise) => total + exercise.sets.filter(isCompletedWorkingSet).length, 0) };
}
