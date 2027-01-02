import { useCallback } from 'react';
import { useExerciseCatalog } from '../state/ExerciseCatalogContext';
import { useT } from '../state/LanguageContext';
import { usePlans } from '../state/PlansContext';
import { useWorkouts } from '../state/WorkoutContext';

/** Deletes a custom exercise; the Undo bar says so when workouts or routines still hold their copy. */
export function useRemoveExercise(): (id: string) => void {
  const t = useT();
  const { removeCustomExercise } = useExerciseCatalog();
  const { completedWorkouts } = useWorkouts();
  const { plans, standaloneRoutines } = usePlans();
  return useCallback(
    (id) => {
      const routines = [...standaloneRoutines, ...plans.flatMap((plan) => plan.routines)];
      const used = [...completedWorkouts, ...routines].some((record) =>
        record.exercises.some((exercise) => (exercise.exerciseId ?? exercise.exerciseSnapshot?.id) === id),
      );
      removeCustomExercise(id, used ? t('exercises.recordsKeepIt') : undefined);
    },
    [completedWorkouts, plans, removeCustomExercise, standaloneRoutines, t],
  );
}
