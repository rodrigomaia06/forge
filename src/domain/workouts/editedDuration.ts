import { currentTranslate } from '../../i18n/translate';

export interface EditableTiming {
  startedAt: number;
  completedAt?: number | null;
  durationSeconds?: number;
}

/** True when the user moved the start or end of an already-saved workout. */
export function timingEdited(original: EditableTiming, draft: EditableTiming): boolean {
  return (
    draft.startedAt !== original.startedAt ||
    (draft.completedAt ?? draft.startedAt) !== (original.completedAt ?? original.startedAt)
  );
}

/**
 * Duration to store when saving a past workout. Untouched timestamps keep the
 * recorded duration (manual, paused or imported, possibly absent); a moved
 * start or end recomputes it from the interval. Pass `original` as null for a
 * new workout, which always derives it from the interval.
 */
export function resolveEditedDuration(
  original: EditableTiming | null,
  draft: EditableTiming,
): number | undefined {
  if (original && !timingEdited(original, draft)) return draft.durationSeconds;
  return Math.round(((draft.completedAt ?? draft.startedAt) - draft.startedAt) / 1000);
}

/**
 * End timestamp for an end time of day chosen against a start: the same day as
 * the start, or the next day when that would end before the workout began
 * (an overnight workout). Equal times stay equal, so the editor can reject them.
 */
export function endForTimeOfDay(startedAt: number, endTime: number): number {
  const next = new Date(startedAt);
  const time = new Date(endTime);
  next.setHours(time.getHours(), time.getMinutes(), time.getSeconds(), 0);
  if (next.getTime() < startedAt) next.setDate(next.getDate() + 1);
  return next.getTime();
}

/**
 * Moves a workout to another calendar day. The start takes the new date and the
 * end keeps its clock time and its day offset from the start, so an overnight
 * workout stays overnight and the duration is kept.
 */
export function moveWorkoutToDate(
  startedAt: number,
  completedAt: number,
  date: Date,
): { startedAt: number; completedAt: number } {
  const start = new Date(startedAt);
  const end = new Date(completedAt);
  const dayOffset = Math.round(
    (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
      Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000,
  );
  const nextStart = new Date(start);
  nextStart.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  const nextEnd = new Date(nextStart);
  nextEnd.setDate(nextEnd.getDate() + dayOffset);
  nextEnd.setHours(end.getHours(), end.getMinutes(), end.getSeconds(), 0);
  return { startedAt: nextStart.getTime(), completedAt: nextEnd.getTime() };
}

/** Why a recorded interval cannot be saved because it lies after `now`, or null. */
export function futureTimingError(startedAt: number, completedAt: number, now: number): string | null {
  if (startedAt > now) return currentTranslate()('history.startFuture');
  if (completedAt > now) return currentTranslate()('history.endFuture');
  return null;
}
