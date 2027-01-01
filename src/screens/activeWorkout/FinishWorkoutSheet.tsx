import { scaleUI } from '../../theme/scale';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { implausibleSetValues } from '../../domain/workouts/setPlausibility';
import { useWorkouts } from '../../state/WorkoutContext';
import {
  ForgeReviewSheet,
  ForgeText as Text,
} from '../../components/ui';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import type { FinishRoutineChoice, Workout, WorkoutPlan, WorkoutRoutine } from '../../types';
import { isUnilateralExercise } from '../../domain/exercises/laterality';
import { workoutFinishSummary } from '../../domain/workouts/finishWorkout';
import { hasRoutineStructureChanged } from '../../domain/workouts/routineStructure';
import { formatElapsed } from './activeWorkoutFormatters';
import { useT } from '../../state/LanguageContext';
import { FinishRoutineChoices } from './FinishRoutineChoices';
import { FinishWarningCount } from './FinishWarningCount';
import { UnusualValuesSection } from './UnusualValuesSection';
import { useReviewSheetKeyboardLift } from './useReviewSheetKeyboardLift';

export function FinishWorkoutSheet({
  workout,
  visible,
  source,
  plans,
  onClose,
  onFinish,
}: {
  workout: Workout;
  visible: boolean;
  source?: WorkoutRoutine;
  plans: WorkoutPlan[];
  onClose: () => void;
  onFinish: (choice: FinishRoutineChoice) => Promise<boolean>;
}) {
  const theme = useForgeTheme();
  const { completedWorkouts, updateSet, toggleSet } = useWorkouts();
  const { onSetInputFocus, scrollRef, onScrollOffsetChange } = useReviewSheetKeyboardLift();
  const t = useT();
  const defaultName = t('live.newRoutineName', {
    name: source?.name ?? workout.routineStructureBaseline?.routineName ?? workout.name,
  });
  const [choice, setChoice] = useState('');
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setChoice('');
      setName(defaultName);
      setError('');
    }
  }, [visible, defaultName]);
  const locked = useRef(false);
  const [error, setError] = useState('');
  const summary = workoutFinishSummary(workout);
  const changed = Boolean(workout.routineId && (hasRoutineStructureChanged(workout) || !source));
  const requiresRoutineChoice = changed || !workout.routineId;
  const destination = plans.find((plan) => plan.id === (workout.planId ?? source?.planId));
  const close = () => {
    if (!locked.current) onClose();
  };
  const body = { ...typeScale.body, color: theme.textSecondary };
  const title = { ...typeScale.cardTitle, color: theme.textPrimary };
  const finishLabel = summary.incomplete
    ? t('live.finishIncomplete', { count: summary.incomplete })
    : t('live.finishWorkout');
  const submit = async () => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await onFinish(
        choice === 'new'
          ? { kind: 'new', name }
          : choice === 'update'
            ? { kind: 'update' }
            : { kind: 'keep' },
      );
      if (!result)
        setError(t('live.finishFailed'));
    } catch {
      setError(t('live.finishFailed'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  return (
    <ForgeReviewSheet
      name="finish-workout"
      visible={visible}
      title={t('live.finishWorkout')}
      confirmLabel={finishLabel}
      finishCheck
      scrollRef={scrollRef}
      onScrollOffsetChange={onScrollOffsetChange}
      busy={busy}
      disabled={(requiresRoutineChoice && !choice) || (choice === 'new' && !name.trim())}
      error={error}
      onConfirm={() => void submit()}
      onClose={close}
      canClose={() => !locked.current}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: scaleUI(16) }}>
        <View style={{ flex: 1, minWidth: 0, gap: scaleUI(6) }}>
          <Text style={title}>{workout.name}</Text>
          <Text style={body}>
            {formatElapsed(
              workout.automaticTimeTracking === false
                ? (workout.durationSeconds ?? 0)
                : Math.max(0, Math.round((Date.now() - workout.startedAt) / 1000)),
            )}{' '}
            · {t('common.exerciseCount', { count: workout.exercises.length })}
          </Text>
          <Text style={body}>
            {t('live.setsCompleted', { completed: summary.completed, total: summary.total })}
          </Text>
          {summary.incomplete > 0 && workout.exercises.some(isUnilateralExercise) ? (
            <Text style={body}>{t('live.incompleteSidesKept')}</Text>
          ) : null}
        </View>
        <FinishWarningCount
          incomplete={summary.incomplete}
          toCheck={visible ? implausibleSetValues(workout, completedWorkouts).length : 0}
        />
      </View>
      <UnusualValuesSection
        workout={workout}
        updateSet={updateSet}
        toggleSet={toggleSet}
        onInputFocus={onSetInputFocus}
      />
      {requiresRoutineChoice ? (
        <FinishRoutineChoices
          changed={changed}
          hasSource={Boolean(source)}
          choice={choice}
          onChoose={setChoice}
          name={name}
          onNameChange={setName}
          destination={destination?.name}
        />
      ) : null}
    </ForgeReviewSheet>
  );
}
