import type { WorkoutExercise } from '../../types';

/**
 * The between-sets rest that applies to a workout exercise, or undefined when
 * only the General default does. Precedence: per-exercise override, then the
 * workout snapshot, then the catalogue. The live timer and the exercise info
 * sheet both read this, so what the sheet shows is what the timer uses.
 */
export function exerciseRestSeconds(
  exercise: Pick<WorkoutExercise, 'exerciseId' | 'exerciseSnapshot'>,
  overrides: Readonly<Record<string, number>>,
  catalog: readonly { id: string; restSeconds?: number }[],
): number | undefined {
  const exerciseId = exercise.exerciseId ?? exercise.exerciseSnapshot?.id;
  const override = exerciseId ? overrides[exerciseId] : undefined;
  const catalogRest = exerciseId ? catalog.find((item) => item.id === exerciseId)?.restSeconds : undefined;
  return override ?? exercise.exerciseSnapshot?.restSeconds ?? catalogRest;
}
