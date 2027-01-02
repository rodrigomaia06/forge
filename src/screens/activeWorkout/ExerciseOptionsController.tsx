import React, { useEffect, useState } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useAfterSheetClose } from '../../components/ui';
import { useWorkouts } from '../../state/WorkoutContext';
import { effectiveTracking, trackingFields } from '../../domain/exercises/tracking';
import { exerciseCatalogById } from '../../data/exerciseCatalog';
import { useForgeReducedMotion } from '../../theme/motion';
import { runWhenIdle } from '../../utils/idle';
import type { RootNavigationProp } from '../../types';
import type { ExerciseSectionProps } from './activeWorkoutTypes';
import { animateLayout } from './activeWorkoutFeedback';
import { ExerciseOptionsSheet } from './WorkoutSheets';

type Props = Pick<
  ExerciseSectionProps,
  | 'exercise'
  | 'onTrackingChange'
  | 'updateExercise'
  | 'removeExercise'
  | 'addWarmupSets'
  | 'onReplaceExercise'
  | 'glide'
> & { openRequest: number };

export function ExerciseOptionsController({
  exercise,
  openRequest,
  onTrackingChange,
  updateExercise,
  removeExercise,
  addWarmupSets,
  onReplaceExercise,
  glide,
}: Props) {
  const [visible, setVisible] = useState(false);
  const [restorePreviousSessions, setRestorePreviousSessions] = useState(false);
  const [previousSessionPushStarted, setPreviousSessionPushStarted] = useState(false);
  const [enterInstant, setEnterInstant] = useState(false);
  const { runAfterClose, onClosed } = useAfterSheetClose();
  const navigation = useNavigation<RootNavigationProp>();
  const screenIsFocused = useIsFocused();
  const reducedMotion = useForgeReducedMotion();
  const { completedWorkouts } = useWorkouts();
  const fields = trackingFields[effectiveTracking(exercise)];
  const canBuildWarmups =
    Boolean(addWarmupSets) && fields.includes('weight') && fields.includes('reps');
  const hasExerciseInfo =
    Boolean(exercise.exerciseSnapshot) || exerciseCatalogById.has(exercise.exerciseId ?? '');

  useEffect(() => {
    setEnterInstant(false);
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, [openRequest]);

  useEffect(() => {
    if (!screenIsFocused) {
      if (previousSessionPushStarted) setPreviousSessionPushStarted(false);
      return;
    }
    if (restorePreviousSessions && !previousSessionPushStarted) {
      return runWhenIdle(() => {
        setEnterInstant(true);
        setVisible(true);
        setRestorePreviousSessions(false);
      });
    }
  }, [previousSessionPushStarted, restorePreviousSessions, screenIsFocused]);

  return (
    <ExerciseOptionsSheet
      exercise={exercise}
      visible={visible}
      enterInstant={enterInstant}
      onTrackingChange={
        onTrackingChange
          ? (mode) => onTrackingChange(exercise.id, mode)
          : undefined
      }
      onClose={() => setVisible(false)}
      onClosed={onClosed}
      onEditNote={updateExercise ? (note) => updateExercise(exercise.id, { note }) : undefined}
      onToggleOffSession={
        updateExercise
          ? () => updateExercise(exercise.id, { offSession: !exercise.offSession })
          : undefined
      }
      onOpenPreviousSessions={() => undefined}
      addWarmupSets={
        canBuildWarmups && addWarmupSets ? (sets) => addWarmupSets(exercise.id, sets) : undefined
      }
      onOpenExerciseInfo={hasExerciseInfo ? () => undefined : undefined}
      completedWorkouts={completedWorkouts}
      onOpenWorkout={(workoutId) => {
        setVisible(false);
        setRestorePreviousSessions(true);
        setPreviousSessionPushStarted(true);
        navigation.push('WorkoutDetails', {
          workoutId,
          returnTo: 'ActiveWorkout',
          returnContext: 'previous-sessions',
        });
      }}
      // This sheet is rendered inside the exercise it removes, so its exit ends first.
      onRemove={() =>
        runAfterClose(() => {
          if (!glide) animateLayout(reducedMotion);
          removeExercise(exercise.id);
        })
      }
      onReplaceExercise={
        onReplaceExercise ? () => runAfterClose(() => onReplaceExercise(exercise.id)) : undefined
      }
    />
  );
}
