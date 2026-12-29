import { localNumbers } from '../../utils/numberFormat';
import type { Workout, WorkoutSet } from '../../types';
import { measurementsFor } from '../../domain/exercises/tracking';
import { currentTranslate } from '../../i18n/translate';
import { taxonomyText } from '../../i18n/taxonomy';

export interface CsvSessionChange {
  label: string;
  before: string;
  after: string;
}
const tagKeys = {
  'Warm Up': 'tagWarmUp',
  'Drop Set': 'tagDropSet',
  Failure: 'tagFailure',
  'Back-Off': 'tagBackOff',
} as const;
function setLabel(set: WorkoutSet | undefined): string {
  const t = currentTranslate();
  if (!set) return t('dataTransfer.noSet');
  const reps = t('dataTransfer.unitReps');
  const any = t('dataTransfer.anyValue');
  const values = measurementsFor(undefined, set).map(
    (entry) => localNumbers(`${entry.value} ${entry.kind === 'reps' ? reps : entry.kind === 'rpe' ? 'RPE' : entry.unit}`),
  );
  for (const target of set.plannedTargets ?? [])
    values.push(
      localNumbers(t('dataTransfer.plannedTarget', {
        min: target.minValue ?? any,
        max: target.maxValue ?? any,
        unit: target.kind === 'reps' ? reps : target.unit,
      })),
    );
  const tag = set.tag && set.tag in tagKeys ? t(`dataTransfer.${tagKeys[set.tag as keyof typeof tagKeys]}`) : set.tag;
  return [...values, tag, set.comment].filter(Boolean).join(' · ') || t('dataTransfer.noValues');
}
/** Positions describe the source order; they do not decide import identity. */
export function csvSessionChanges(
  before: Workout,
  after: Workout,
  /** How to show an exercise name; differences are always found on the stored names. */
  exerciseName: (exercise: Workout['exercises'][number]) => string = (exercise) => exercise.name,
): CsvSessionChange[] {
  const t = currentTranslate();
  const changes: CsvSessionChange[] = [];
  const add = (
    label: string,
    previous: string | undefined,
    next: string | undefined,
    shown: [string | undefined, string | undefined] = [previous, next],
  ) => {
    if ((previous ?? '') !== (next ?? '')) {
      const none = t('dataTransfer.noneValue');
      changes.push({ label, before: shown[0] || none, after: shown[1] || none });
    }
  };
  const seconds = (count: number | undefined) =>
    count === undefined ? undefined : t('dataTransfer.durationSeconds', { count });
  add(t('dataTransfer.workoutName'), before.name, after.name);
  add(t('dataTransfer.workoutType'), before.type, after.type, [
    taxonomyText(t, 'workoutTypes', before.type),
    taxonomyText(t, 'workoutTypes', after.type),
  ]);
  add(t('dataTransfer.sessionNote'), before.note, after.note);
  add(t('dataTransfer.duration'), seconds(before.durationSeconds), seconds(after.durationSeconds));
  for (let index = 0; index < Math.max(before.exercises.length, after.exercises.length); index++) {
    const previous = before.exercises[index],
      next = after.exercises[index];
    const name = exerciseName(next ?? previous);
    add(t('dataTransfer.exerciseNumber', { number: index + 1 }), previous?.name, next?.name, [
      previous && exerciseName(previous),
      next && exerciseName(next),
    ]);
    add(t('dataTransfer.exerciseNote', { name }), previous?.note, next?.note);
    add(t('dataTransfer.exerciseSuperset', { name }), previous?.supersetId, next?.supersetId);
    for (let set = 0; set < Math.max(previous?.sets.length ?? 0, next?.sets.length ?? 0); set++) {
      add(t('dataTransfer.exerciseSet', { name, number: set + 1 }), setLabel(previous?.sets[set]), setLabel(next?.sets[set]));
      const oldSet = previous?.sets[set],
        newSet = next?.sets[set];
      if (oldSet && newSet && setLabel(oldSet) === setLabel(newSet)) {
        const keys = new Set([
          ...Object.keys(oldSet.importMetadata ?? {}),
          ...Object.keys(newSet.importMetadata ?? {}),
        ]);
        for (const key of keys)
          add(
            `${t('dataTransfer.exerciseSet', { name, number: set + 1 })}: ${key}`,
            oldSet.importMetadata?.[key],
            newSet.importMetadata?.[key],
          );
      }
    }
  }
  return changes;
}
