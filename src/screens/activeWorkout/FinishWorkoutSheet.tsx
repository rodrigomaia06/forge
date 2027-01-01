import { ForgeSheetScrollView } from '../../components/ui/ForgeSheetScrollView';
import { scaleUI } from '../../theme/scale';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgeCard,
  ForgeConfirmationDialog,
  ForgeSheetHeader,
  ForgeSingleSelectList,
  ForgeText as Text,
  ForgeTextInput,
  Icon,
  ForgeWorkoutFinishAction,
} from '../../components/ui';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { spacing, typeScale, restTimerColors, radii } from '../../theme/tokens';
import type { FinishRoutineChoice, Workout, WorkoutPlan, WorkoutRoutine } from '../../types';
import { isUnilateralExercise } from '../../domain/exercises/laterality';
import { workoutFinishSummary } from '../../domain/workouts/finishWorkout';
import { hasRoutineStructureChanged } from '../../domain/workouts/routineStructure';
import { formatElapsed } from './activeWorkoutFormatters';
import { useT } from '../../state/LanguageContext';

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
  const insets = useSafeAreaInsets();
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
  if (!requiresRoutineChoice && summary.incomplete > 0) {
    return (
      <ForgeConfirmationDialog
        visible={visible}
        title={t('live.incompleteTitle', { count: summary.incomplete })}
        message={[
          t('live.incompleteMessage', { name: workout.name, completed: summary.completed, total: summary.total }),
          workout.exercises.some(isUnilateralExercise) ? t('live.incompleteSidesKept') : '',
        ].filter(Boolean).join(' ')}
        cancelLabel={t('live.keepWorkingOut')}
        confirmLabel={finishLabel}
        confirmTone="success"
        busy={busy}
        error={error}
        onCancel={close}
        onConfirm={() => void submit()}
        testID="finish-incomplete-confirmation"
      />
    );
  }
  return (
    <ForgeBottomSheet
      visible={visible}
      accessibilityLabel={t('live.closeFinish')}
      onClose={close}
      onBeforeClose={() => !locked.current}
      dragEnabled={!busy}
      testID="finish-workout-sheet"
      keyboardAvoiding
    >
      {(dismiss) => (
        <>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader
            testID="finish-workout-header"
            title={t('live.finishWorkout')}
            onClose={dismiss}
            closePosition="left"
            trailing={
              <ForgeWorkoutFinishAction
                accessibilityLabel={finishLabel}
                loading={busy}
                disabled={(requiresRoutineChoice && !choice) || (choice === 'new' && !name.trim())}
                onPress={() => void submit()}
              />
            }
          />
          {error ? (
            <View style={{ paddingHorizontal: spacing.screen, paddingVertical: scaleUI(8) }}>
              <Text accessibilityRole="alert" style={{ ...body, color: theme.textDestructive }}>
                {error}
              </Text>
            </View>
          ) : null}
          <ForgeSheetScrollView
            testID="finish-workout-scroll"
            keyboardShouldPersistTaps="handled"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{
              padding: spacing.screen,
              paddingBottom: spacing.screen + insets.bottom,
              gap: scaleUI(16),
            }}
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
              </View>
              {workout.exercises.length > 0 && summary.incomplete > 0 ? (
                <View
                  testID="finish-incomplete-count"
                  accessibilityLabel={t('live.incompleteTitle', { count: summary.incomplete })}
                  style={{ alignItems: 'flex-end', gap: scaleUI(2), flexShrink: 0 }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleUI(6) }}>
                    <Icon name="alert-triangle" size={20} color={restTimerColors.warning} />
                    <Text style={{ ...typeScale.metricLarge, color: theme.textPrimary }}>
                      {summary.incomplete}
                    </Text>
                  </View>
                  <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
                    {t('live.incomplete')}
                  </Text>
                </View>
              ) : null}
            </View>
            {requiresRoutineChoice ? (
              <View style={{ gap: scaleUI(8) }}>
                <Text style={title}>{changed ? t('live.routineChanges') : t('live.saveWorkout')}</Text>
                {changed && !source ? (
                  <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
                    {t('live.routineDeleted')}
                  </Text>
                ) : null}
                <ForgeCard variant="nested" size="compact" testID="finish-routine-choices">
                  <ForgeSingleSelectList
                    embedded
                    selectedValue={choice}
                    onSelect={setChoice}
                    disableVirtualization
                    options={[
                      {
                        value: 'keep',
                        label: changed
                          ? source
                            ? t('live.keepOriginalRoutine')
                            : t('live.saveWorkoutOnly')
                          : t('live.historyOnly'),
                        description:
                          changed && source
                            ? t('live.leaveTemplate')
                            : t('live.saveToHistory'),
                      },
                      ...(changed && source
                        ? [
                            {
                              value: 'update',
                              label: t('live.updateRoutine'),
                              description: t('live.updateRoutineDescription'),
                            },
                          ]
                        : []),
                      {
                        value: 'new',
                        label: changed ? t('live.saveAsNewRoutine') : t('live.saveAsRoutine'),
                        description: changed
                          ? t('live.newRoutineCopy')
                          : t('live.newRoutineFresh'),
                      },
                    ]}
                  />
                  {choice === 'new' ? (
                    <View style={{ paddingHorizontal: scaleUI(12), paddingBottom: scaleUI(12) }}>
                      <ForgeCard
                        variant="nested"
                        size="compact"
                        testID="new-routine-details"
                        style={{
                          backgroundColor: theme.surfaceInset,
                          padding: scaleUI(14),
                          gap: scaleUI(8),
                        }}
                      >
                        <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
                          {t('live.routineName')}
                        </Text>
                        <ForgeTextInput
                          accessibilityLabel={t('live.newRoutineNameLabel')}
                          value={name}
                          onChangeText={setName}
                          style={{
                            ...typeScale.body,
                            color: theme.textPrimary,
                            minHeight: scaleUI(48),
                            paddingHorizontal: scaleUI(14),
                            paddingVertical: scaleUI(10),
                            borderRadius: radii.control,
                            borderWidth: 1,
                            borderColor: theme.border,
                            backgroundColor:
                              theme.colorScheme === 'light' ? theme.surfaceElevated : theme.input,
                          }}
                        />
                        <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
                          {t('live.destination', { name: destination?.name ?? t('live.standaloneRoutines') })}
                        </Text>
                      </ForgeCard>
                    </View>
                  ) : null}
                </ForgeCard>
              </View>
            ) : null}
          </ForgeSheetScrollView>
        </>
      )}
    </ForgeBottomSheet>
  );
}
