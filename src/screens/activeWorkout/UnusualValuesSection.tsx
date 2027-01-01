/**
 * "Check these values": the sets holding a value that looks like a typing mistake, shown as the live workout's
 * own set rows and edited there through the caller's draft updates. The suspicious field is amber until the
 * value is plausible; its row stays listed while the sheet is open, so it never leaves from under a finger.
 * Renders nothing when no set was ever flagged.
 */
import React, { useMemo, useRef } from 'react';
import { View } from 'react-native';

import { ForgeExerciseName, ForgeText as Text } from '../../components/ui';
import { exerciseCatalogById } from '../../data/exerciseCatalog';
import { isUnilateralExercise } from '../../domain/exercises/laterality';
import { effectiveTracking, previousMeasurementSummary, trackingFields, usesShortDistance } from '../../domain/exercises/tracking';
import { implausibleSetValues } from '../../domain/workouts/setPlausibility';
import { useExerciseText, useT } from '../../state/LanguageContext';
import { useSettings } from '../../state/SettingsContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import type { SetMeasurementKind, Workout, WorkoutExercise, WorkoutSetChanges } from '../../types';
import { lightHaptic } from './activeWorkoutFeedback';
import type { MeasureSetInput } from './activeWorkoutTypes';
import { setFieldText, SetRow, sideCompletionChanges } from './SetRow';
import { useSetRowLayout } from './useSetRowLayout';

interface SetActions {
  updateSet: (exerciseId: string, setId: string, changes: WorkoutSetChanges) => void;
  toggleSet: (exerciseId: string, setId: string) => void;
  onInputFocus?: (measure: MeasureSetInput) => void;
}

export function UnusualValuesSection({ workout, ...actions }: { workout: Workout } & SetActions) {
  const t = useT();
  const theme = useForgeTheme();
  const { completedWorkouts } = useWorkouts();
  const issues = useMemo(() => implausibleSetValues(workout, completedWorkouts), [workout, completedWorkouts]);
  const listed = useRef(new Set<string>());
  const flagged = new Map<string, SetMeasurementKind[]>();
  for (const issue of issues) {
    const set = workout.exercises.find((item) => item.id === issue.exerciseId)?.sets[issue.setNumber - 1];
    if (!set) continue;
    const key = JSON.stringify([issue.exerciseId, set.id]);
    listed.current.add(key);
    flagged.set(key, [...(flagged.get(key) ?? []), issue.kind]);
  }
  const exercises = workout.exercises.filter((exercise) =>
    exercise.sets.some((set) => listed.current.has(JSON.stringify([exercise.id, set.id]))),
  );
  if (!exercises.length) return null;
  return (
    <View testID="unusual-values" style={{ gap: scaleUI(8) }}>
      <Text accessibilityRole="header" style={{ ...typeScale.cardTitle, color: theme.textPrimary }}>
        {t('live.checkValues')}
      </Text>
      {exercises.map((exercise) => (
        <ListedSets key={exercise.id} exercise={exercise} listed={listed.current} flagged={flagged} {...actions} />
      ))}
    </View>
  );
}

function ListedSets({
  exercise,
  listed,
  flagged,
  updateSet,
  toggleSet,
  onInputFocus,
}: {
  exercise: WorkoutExercise;
  listed: Set<string>;
  flagged: Map<string, SetMeasurementKind[]>;
} & SetActions) {
  const theme = useForgeTheme();
  const exerciseText = useExerciseText();
  const { preferences } = useSettings();
  const trackingType = effectiveTracking(exercise);
  const shortDistance = usesShortDistance(exercise);
  const unilateral = isUnilateralExercise(exercise)
    || exerciseCatalogById.get(exercise.exerciseId ?? '')?.laterality === 'unilateral';
  const leadSideKey = exercise.exerciseId ?? exercise.exerciseSnapshot?.id;
  const rows = exercise.sets
    .map((set, index) => ({ set, index, key: JSON.stringify([exercise.id, set.id]) }))
    .filter((row) => listed.has(row.key));
  const { stacked, widths, onLayout, probe } = useSetRowLayout(
    trackingFields[trackingType].map((kind) => ({
      header: '',
      values: rows.map(({ set }) => setFieldText(set, kind, preferences.units, shortDistance, 'next-session')),
      baseWidth: scaleUI(60),
    })),
    rows.map(({ set }) => previousMeasurementSummary(set, preferences.units, shortDistance) || '—'),
  );
  return (
    <View onLayout={onLayout} style={{ gap: scaleUI(4) }}>
      {probe}
      <ForgeExerciseName style={{ ...typeScale.supporting, color: theme.textSecondary }}>
        {exerciseText.name(exercise)}
      </ForgeExerciseName>
      {rows.map(({ set, index, key }) => (
        <SetRow
          key={key}
          set={set}
          index={index}
          layout={{ stacked, widths }}
          trackingType={trackingType}
          shortDistance={shortDistance}
          warn={flagged.get(key)}
          unilateral={unilateral}
          leadSide={(leadSideKey ? preferences.exerciseLeadSide[leadSideKey] : undefined) ?? 'left'}
          onChange={(changes) => updateSet(exercise.id, set.id, changes)}
          onToggle={() => {
            lightHaptic();
            toggleSet(exercise.id, set.id);
          }}
          onSetSides={(sides) => {
            lightHaptic();
            updateSet(exercise.id, set.id, sideCompletionChanges(sides));
          }}
          onInputFocus={onInputFocus}
        />
      ))}
    </View>
  );
}
