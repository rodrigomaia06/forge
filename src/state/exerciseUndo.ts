/** Undo for one exercise of the running workout or of an editor's unsaved copy. */
import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { WorkoutExercise } from '../types';
import { useExerciseText, useT } from './LanguageContext';
import { shortName, useUndo, type UndoOffer } from './undo';
import { restoreExercise, type ChangedExercise } from './undoMutations';
import { makeWorkoutId } from './workoutMutations';

export type ExerciseChange = 'removed' | 'replaced' | 'tracking';

export function useExerciseUndo() {
  const t = useT();
  const exerciseText = useExerciseText();
  const { offerUndo } = useUndo();
  return useCallback(
    (
      change: ExerciseChange,
      before: WorkoutExercise,
      { cleared = false, live = false }: { cleared?: boolean; live?: boolean },
      restore: () => boolean | Promise<boolean>,
    ): UndoOffer => {
      const name = exerciseText.name(before);
      const short = shortName(name);
      return offerUndo({
        name,
        live,
        restore,
        text:
          change === 'removed'
            ? t('common.itemDeleted', { name: short })
            : change === 'replaced'
              ? t('live.exerciseReplaced', { name: short })
              : t('live.trackingChanged'),
        detail: !cleared
          ? undefined
          : change === 'tracking'
            ? t('live.valuesCleared', { name: short })
            : t('live.setsCleared'),
      });
    },
    [exerciseText, offerUndo, t],
  );
}

/** The offer ends when the editor loses focus: its copy is saved or dropped then. */
export function useDraftExerciseUndo(
  update: (restore: (exercises: readonly WorkoutExercise[]) => WorkoutExercise[]) => void,
) {
  const offerExerciseUndo = useExerciseUndo();
  const updateRef = useRef(update);
  updateRef.current = update;
  const last = useRef<UndoOffer | null>(null);
  useFocusEffect(useCallback(() => () => void last.current?.end(), []));
  return useCallback(
    (change: ExerciseChange, changed: ChangedExercise): void => {
      const newId = makeWorkoutId('exercise');
      last.current = offerExerciseUndo(
        change,
        changed.before,
        { cleared: change !== 'removed' },
        () => {
          updateRef.current((exercises) => restoreExercise(exercises, changed, newId));
          return true;
        },
      );
    },
    [offerExerciseUndo],
  );
}
