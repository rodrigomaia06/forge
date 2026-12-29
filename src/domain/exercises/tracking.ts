import { exerciseCatalog } from '../../data/exerciseCatalog';
import { currentTranslate } from '../../i18n/translate';
import { storedEntryText } from '../../utils/numberFormat';
import type { SetMeasurement, SetMeasurementKind, TrackingType, UnitsPreference, WorkoutSet } from '../../types';
export const trackingFields: Record<TrackingType, readonly SetMeasurementKind[]> = {
  'weight-reps': ['weight', 'reps'], 'bodyweight-reps': ['reps'], 'weighted-bodyweight': ['addedWeight', 'reps'], 'assisted-bodyweight': ['addedWeight', 'reps'], 'reps-only': ['reps'],
  duration: ['duration'], 'duration-weight': ['duration', 'weight'], 'distance-duration': ['distance', 'duration'], 'weight-distance': ['weight', 'distance'],
  distance: ['distance'],
  'weighted-bodyweight-duration': ['addedWeight', 'duration'],
  'assisted-bodyweight-duration': ['addedWeight', 'duration'],
};
export const measurementUnit: Record<SetMeasurementKind, SetMeasurement['unit']> = { reps: 'count', weight: 'kg', addedWeight: 'kg', duration: 'sec', distance: 'km', rpe: 'rpe' };
const KG_PER_LB = 0.45359237;
const KM_PER_MI = 1.609344;
const KM_PER_YD = 0.0009144;

/**
 * Distance is stored in km. Weight-distance movements (carries, sleds) and a
 * few short cardio efforts (sprints, pool swims) are entered and shown in
 * metres, or yards for imperial users, so 40 m is not typed as 0.04 km.
 */
const SHORT_DISTANCE_EXERCISE_IDS: ReadonlySet<string> = new Set([
  'sprint', 'shuttle-run', 'soccer-sprint-drills', 'bear-crawl', 'kinetic-linear-3-part-start-technique',
  'swimming', 'swimming-freestyle', 'swimming-backstroke', 'swimming-breaststroke', 'swimming-butterfly',
]);

export function usesShortDistance(exercise: Parameters<typeof effectiveTracking>[0] & { exerciseId?: string; exerciseSnapshot?: { id?: string; trackingType?: TrackingType } }): boolean {
  const mode = effectiveTracking(exercise);
  if (mode === 'weight-distance') return true;
  const id = exercise.exerciseSnapshot?.id ?? exercise.exerciseId;
  return trackingFields[mode].includes('distance') && id !== undefined && SHORT_DISTANCE_EXERCISE_IDS.has(id);
}

/** Short-distance units (m, or yd for imperial) in one stored km. */
export function shortDistancePerKm(units: UnitsPreference): number {
  return units === 'imperial' ? 1 / KM_PER_YD : 1000;
}

/**
 * Display factor from the stored unit, the unit label and the decimals kept when showing a stored value.
 * Converted imperial values round for display (70.548 lb shows 70.5, 3.107 mi shows 3.11), in entry fields
 * too; a field keeps a typed value of up to 2 decimals (70.25 lb stays 70.25).
 */
function displayScale(kind: SetMeasurementKind, units: UnitsPreference, short: boolean, readOnly = false): { factor: number; unit: string; decimals: number } {
  const imperial = units === 'imperial';
  if (kind === 'distance' && short) return { factor: shortDistancePerKm(units), unit: imperial ? 'yd' : 'm', decimals: readOnly ? 1 : 3 };
  if (imperial && measurementUnit[kind] === 'kg')
    return { factor: 1 / KG_PER_LB, unit: 'lb', decimals: readOnly ? 1 : 3 };
  if (imperial && measurementUnit[kind] === 'km')
    return { factor: 1 / KM_PER_MI, unit: 'mi', decimals: readOnly ? 2 : 3 };
  return { factor: 1, unit: measurementUnit[kind], decimals: 3 };
}

export function displayMeasurementUnit(kind: SetMeasurementKind, units: UnitsPreference, short = false): string {
  return displayScale(kind, units, short).unit;
}

/**
 * Imports carry only "weight". A source name that says "Weighted ..." or
 * "... (Assisted)" tells that the weight is added to, or taken off, bodyweight.
 */
export function bodyweightLoadFromName(name: string): 'weighted' | 'assisted' | undefined {
  if (/\bassisted\b/i.test(name)) return 'assisted';
  return /\bweighted\b/i.test(name) ? 'weighted' : undefined;
}

export function parseDecimalEntry(text: string): number {
  const decimal = text.trim().replace(',', '.');
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal) ? Number(decimal) : NaN;
}

export function canonicalMeasurementText(text: string, kind: SetMeasurementKind, units: UnitsPreference, short = false): string {
  const { factor } = displayScale(kind, units, short);
  const number = parseDecimalEntry(text);
  if (factor === 1) return storedEntryText(text);
  if (!Number.isFinite(number)) return text;
  // A short distance is stored as km; 12 significant digits drop the float tail (40 m is exactly 0.04).
  return String(short && kind === 'distance' ? Number((number / factor).toPrecision(12)) : number / factor);
}

/** `readOnly` rounds converted imperial values for display; leave it off for anything the user edits. */
export function displayMeasurementText(text: string, kind: SetMeasurementKind, units: UnitsPreference, short = false, readOnly = false): string {
  const { factor, decimals } = displayScale(kind, units, short, readOnly);
  const number = parseDecimalEntry(text);
  if (!Number.isFinite(number)) return text;
  if (factor !== 1) {
    const converted = number * factor;
    // A value typed with up to 2 decimals stays as typed; a converted one rounds as read-only text does.
    const typed = !readOnly && Math.abs(converted - Number(converted.toFixed(2))) < 1e-6;
    return String(Number(converted.toFixed(typed ? 2 : displayScale(kind, units, short, true).decimals)));
  }
  // Metric text is shown as typed, except a float tail left by a lb/mi entry (61.23496995000001 kg).
  const convertible = measurementUnit[kind] === 'kg' || measurementUnit[kind] === 'km';
  const rounded = Number(number.toFixed(decimals));
  return convertible && rounded !== number ? String(rounded) : text;
}

export function trackingFieldLabel(type: TrackingType, kind: SetMeasurementKind, units: UnitsPreference = 'metric', short = false): string {
  const unit = displayMeasurementUnit(kind, units, short);
  if (kind === 'addedWeight')
    return currentTranslate()(type.startsWith('assisted-bodyweight') ? 'exercises.fieldAssisted' : 'exercises.fieldAdded', { unit });
  if (units === 'imperial' && kind === 'weight') return 'lb';
  if (kind === 'distance' && (short || units === 'imperial')) return unit;
  if (kind === 'reps') return currentTranslate()('exercises.fieldReps');
  if (kind === 'duration') return currentTranslate()('exercises.fieldTime');
  return measurementUnit[kind] === 'rpe' ? 'RPE' : measurementUnit[kind];
}
export function measurementsFor(mode: TrackingType | undefined, set: WorkoutSet): SetMeasurement[] {
  if (set.measurements?.length) return mode && !set.importMetadata
      ? set.measurements.filter(
          (entry) => trackingFields[mode].includes(entry.kind) || entry.kind === 'rpe',
        )
      : set.measurements;
  return trackingFields[mode ?? 'weight-reps'].flatMap((kind) => {
    // Legacy sets only ever stored reps + a single weight. Never fabricate a
    // distance/duration/rpe value from the weight column for multi-field types
    // (e.g. weight-distance, distance-duration).
    const legacy = kind === 'reps' ? set.reps : (kind === 'weight' || kind === 'addedWeight') ? set.weight : undefined;
    if (legacy === undefined) return [];
    const value = Number(String(legacy).replace(',', '.'));
    return Number.isFinite(value) && String(legacy).trim() ? [{ id: `${set.id}-${kind}`, kind, unit: measurementUnit[kind], value }] : [];
  });
}
export function updateMeasurement(
  set: WorkoutSet,
  kind: SetMeasurementKind,
  text: string,
): SetMeasurement[] {
  const existing = measurementsFor(undefined, set).filter((entry) => entry.kind !== kind);
  const value = kind === 'duration' ? parseDuration(text) : parseDecimalEntry(text);
  return Number.isFinite(value) && text.trim() ? [...existing, { id: `${set.id}-${kind}`, kind, unit: measurementUnit[kind], value }] : existing;
}
export function measurementText(set: WorkoutSet, kind: SetMeasurementKind): string { const value = measurementsFor(undefined, set).find((entry) => entry.kind === kind)?.value; return value !== undefined ? String(value) : kind === 'reps' ? set.reps : kind === 'weight' || kind === 'addedWeight' ? set.weight : ''; }

/** A user choice is independent of catalogue metadata and survives reseeding. */
export function effectiveTracking(exercise: {
  trackingOverride?: TrackingType;
  trackingType?: TrackingType;
  exerciseSnapshot?: { trackingType?: TrackingType };
}): TrackingType {
  const override = exercise.trackingOverride;
  return override && Object.hasOwn(trackingFields, override)
    ? override
    : (exercise.exerciseSnapshot?.trackingType ?? exercise.trackingType ?? 'weight-reps');
}
export function parseDuration(text: string): number {
  const clock = text.trim().replace(/,/g, ':');
  if (!/^\d+(?::\d{1,2})*$/.test(clock)) return NaN;
  const parts = clock.split(':').map(Number);
  if (parts.slice(1).some((value) => value >= 60)) return NaN;
  const seconds = parts.reduce((total, value) => total * 60 + value, 0);
  return Number.isSafeInteger(seconds) ? seconds : NaN;
}
export function formatDuration(seconds: number): string {
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
export function measurementDisplay(
  set: WorkoutSet,
  kind: SetMeasurementKind,
  units: UnitsPreference = 'metric',
  short = false,
  readOnly = false,
): string {
  const text = measurementText(set, kind);
  return kind === 'duration' && text
    ? formatDuration(Number(text))
    : displayMeasurementText(text, kind, units, short, readOnly);
}
/**
 * A recorded value for compact summaries (the Previous column, previous
 * sessions): distance carries its unit so `5 km × 30:00` never reads as
 * weight × reps; time is already unmistakable as mm:ss.
 */
export function measurementSummary(set: WorkoutSet, kind: SetMeasurementKind, units: UnitsPreference = 'metric', short = false): string {
  const text = measurementDisplay(set, kind, units, short, true);
  return kind === 'distance' && text ? `${text} ${displayMeasurementUnit(kind, units, short)}` : text;
}
export function previousMeasurementSummary(set: Pick<WorkoutSet, 'previous' | 'previousMeasurements'>, units: UnitsPreference, short = false): string {
  if (!set.previousMeasurements?.length) return set.previous?.trim() ?? '';
  return set.previousMeasurements.map(({ kind, value }) => {
    if (kind === 'duration') return formatDuration(value);
    const text = displayMeasurementText(String(value), kind, units, short, true);
    return kind === 'distance' ? `${text} ${displayMeasurementUnit(kind, units, short)}` : text;
  }).join(' × ');
}

export function trackingModeLabel(mode: TrackingType): string {
  const t = currentTranslate();
  const labels: Record<TrackingType, string> = {
    'weight-reps': t('exercises.modeWeightReps'),
    'bodyweight-reps': t('exercises.modeReps'),
    'reps-only': t('exercises.modeReps'),
    'weighted-bodyweight': t('exercises.modeAddedReps'),
    'assisted-bodyweight': t('exercises.modeAssistedReps'),
    duration: t('exercises.modeTime'),
    'duration-weight': t('exercises.modeWeightTime'),
    distance: t('exercises.modeDistance'),
    'distance-duration': t('exercises.modeDistanceTime'),
    'weight-distance': t('exercises.modeWeightDistance'),
    'weighted-bodyweight-duration': t('exercises.modeAddedTime'),
    'assisted-bodyweight-duration': t('exercises.modeAssistedTime'),
  };
  return labels[mode];
}
export function trackingChoices(
  exercise: Parameters<typeof effectiveTracking>[0] & {
    exerciseSnapshot?: { id?: string; trackingType?: TrackingType; workoutTypeIds?: string[] };
  },
): TrackingType[] {
  const base = exercise.exerciseSnapshot?.trackingType ?? exercise.trackingType ?? 'weight-reps';
  // A custom Cardio exercise saved without a tracking type snapshots as weight + reps; keep that
  // choice and add the cardio fields. Catalogue exercises keep their curated choices.
  const snapshotId = exercise.exerciseSnapshot?.id;
  if (
    base === 'weight-reps' &&
    exercise.exerciseSnapshot?.workoutTypeIds?.includes('cardio') &&
    snapshotId !== undefined &&
    !exerciseCatalog.some((item) => item.id === snapshotId)
  )
    return ['weight-reps', 'distance', 'duration', 'distance-duration'];
  if (base.startsWith('assisted-bodyweight'))
    return ['assisted-bodyweight', 'assisted-bodyweight-duration'];
  if (base.startsWith('weighted-bodyweight'))
    return ['weighted-bodyweight', 'weighted-bodyweight-duration'];
  if (base === 'weight-distance') return ['weight-distance', 'duration-weight'];
  if (base === 'weight-reps' || base === 'duration-weight')
    return ['weight-reps', 'duration-weight'];
  if (
    base === 'distance' ||
    base === 'distance-duration' ||
    exercise.exerciseSnapshot?.workoutTypeIds?.includes('cardio')
  )
    return ['distance', 'duration', 'distance-duration'];
  return [base === 'reps-only' ? 'reps-only' : 'bodyweight-reps', 'duration'];
}

/**
 * Fields still needed before a set can be completed. Every field of the mode is
 * required, except Distance + time, which completes with either value (a run
 * may only have its distance or only its time); with neither, both are missing.
 */
export function missingTrackingFields(mode: TrackingType, set: WorkoutSet): SetMeasurementKind[] {
  const fields = trackingFields[mode];
  const missing = fields.filter((kind) => !isValidMeasurementValue(kind, parseDecimalEntry(measurementText(set, kind))));
  if (mode === 'distance-duration' && missing.length < fields.length) {
    return missing.filter((kind) => Boolean(measurementText(set, kind).trim()));
  }
  return missing;
}

export function isValidMeasurementValue(kind: SetMeasurementKind, value: number): boolean {
  return Number.isFinite(value) && value >= 0 &&
    (value > 0 || (kind !== 'reps' && kind !== 'duration' && kind !== 'distance'));
}
