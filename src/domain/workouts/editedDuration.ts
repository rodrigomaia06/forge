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
