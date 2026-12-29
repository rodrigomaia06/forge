import { workoutDayTime } from '../../domain/workouts/calendarDate';
import React, { forwardRef, useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { ForgeEntityName, ForgeText as Text, Icon } from '../../components/ui';
import {
  formatCompactDuration,
  getWorkoutTypePresentation,
} from '../../domain/workouts/presentation';
import { computeWorkoutVolume } from '../../domain/workouts/recordedSets';
import { useExerciseText, useT } from '../../state/LanguageContext';
import { dateFormatter } from '../../utils/dateFormatters';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { ForgeTheme, UnitsPreference, Workout, WorkoutTypePreference } from '../../types';
import { formatVolume } from '../../utils/numberFormat';
import {
  SHARE_MAX_EXERCISES,
  shareExercises,
  shareTotals,
  type ShareDetailLevel,
} from './shareSummary';

/**
 * The card is an image, so its width is fixed and independent of the device.
 * Text still follows the system font size (accessibility), so its height can vary.
 */
export const SHARE_CARD_WIDTH = 360;

/**
 * A non-interactive workout summary drawn with ordinary views so it can be
 * captured as an image. `level` decides how much of the workout it lists.
 */
export const WorkoutShareCard = forwardRef<
  View,
  {
    workout: Workout;
    workoutTypes: WorkoutTypePreference[];
    units: UnitsPreference;
    level: ShareDetailLevel;
  }
>(function WorkoutShareCard({ workout, workoutTypes, units, level }, ref) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const exerciseText = useExerciseText();
  const type = getWorkoutTypePresentation(workout.type, workoutTypes, theme, 0.16);
  const { exerciseCount, setCount } = shareTotals(workout);
  const volumeKg = computeWorkoutVolume(workout);
  const exercises = useMemo(
    () => (level === 'compact' ? [] : shareExercises(workout, units)),
    // `t`: shareExercises formats its values in the interface language.
    [level, units, workout, t],
  );
  const shown = exercises.slice(0, SHARE_MAX_EXERCISES);
  const hiddenExercises = exercises.length - shown.length;
  const date = dateFormatter({
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(workoutDayTime(workout)));

  return (
    <View ref={ref} collapsable={false} testID="workout-share-card" style={styles.card}>
      <View style={styles.brandRow}>
        <Image
          source={require('../../../assets/forge-app-icon-ios.png')}
          style={styles.brandIcon}
          accessibilityIgnoresInvertColors
        />
        <Text style={styles.brand}>Forge</Text>
      </View>

      <View style={styles.identity}>
        <View style={[styles.typeMarker, { backgroundColor: type.background }]}>
          <Icon name={type.icon} size={24} color={type.color} />
        </View>
        <View style={styles.identityCopy}>
          <ForgeEntityName testID="workout-share-name" style={styles.name}>
            {workout.name}
          </ForgeEntityName>
          <Text testID="workout-share-date" style={styles.date}>
            {date}
          </Text>
        </View>
      </View>

      <View style={styles.stats} testID="workout-share-stats">
        <Stat label={t('share.duration')} value={formatCompactDuration(workout.durationSeconds)} />
        <Stat label={t('share.exercises')} value={String(exerciseCount)} />
        <Stat label={t('share.sets')} value={String(setCount)} />
        {volumeKg > 0 ? <Stat label={t('share.volume')} value={formatVolume(volumeKg, units)} /> : null}
      </View>

      {shown.length ? (
        <View style={styles.list} testID="workout-share-exercises">
          {shown.map((exercise, index) => {
            // The detailed card lists warm-ups too, so there the count says which sets it counts.
            const listsMore = level === 'detailed' && exercise.sets.length + exercise.hiddenSets > exercise.setCount;
            const counted = t(listsMore ? 'share.workingSetCount' : 'common.setCount', { count: exercise.setCount });
            return (
              <View key={exercise.key} style={styles.exercise} testID="workout-share-exercise">
                <ForgeEntityName style={styles.exerciseName}>{exerciseText.name(workout.exercises[index])}</ForgeEntityName>
                <Text style={styles.exerciseMeta}>
                  {exercise.bestSet
                    ? t('share.best', { sets: counted, best: exercise.bestSet })
                    : counted}
                </Text>
                {level === 'detailed' ? (
                  <View style={styles.sets} testID="workout-share-sets">
                    {exercise.sets.map((set) => (
                      <View key={set.key} style={styles.setChip}>
                        <Text style={styles.setLabel}>{set.label}</Text>
                        <Text style={styles.setValues}>{set.values}</Text>
                      </View>
                    ))}
                    {exercise.hiddenSets > 0 ? (
                      <Text style={styles.more}>{t('share.moreSets', { count: exercise.hiddenSets })}</Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
          {hiddenExercises > 0 ? (
            <Text style={styles.more}>{t('share.moreExercises', { count: hiddenExercises })}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const createStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    // Self-contained: its own page tone and padding so a capture needs no surrounding chrome.
    card: {
      width: SHARE_CARD_WIDTH,
      backgroundColor: theme.surface,
      padding: 20,
      gap: 18,
      borderRadius: 24,
    },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    brandIcon: { width: 24, height: 24, borderRadius: 6 },
    brand: { color: theme.textSecondary, ...typeScale.controlLabel },
    identity: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    typeMarker: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    identityCopy: { flex: 1, minWidth: 0 },
    name: { color: theme.textPrimary, ...typeScale.sectionTitle },
    date: { color: theme.textSecondary, ...typeScale.supporting },
    stats: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      backgroundColor: theme.surfaceElevated,
      borderRadius: 16,
      paddingVertical: 12,
      paddingHorizontal: 8,
      rowGap: 12,
    },
    stat: { width: '50%', paddingHorizontal: 8 },
    statValue: { color: theme.textPrimary, ...typeScale.metricMedium },
    statLabel: { color: theme.textSecondary, ...typeScale.label },
    list: { gap: 14 },
    exercise: { gap: 2 },
    exerciseName: { color: theme.textPrimary, ...typeScale.cardTitle },
    exerciseMeta: { color: theme.textSecondary, ...typeScale.supporting },
    sets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, alignItems: 'center' },
    setChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: theme.surfaceElevated,
      borderRadius: 10,
      paddingVertical: 4,
      paddingHorizontal: 8,
    },
    setLabel: { color: theme.textSecondary, ...typeScale.label },
    setValues: { color: theme.textPrimary, ...typeScale.label },
    more: { color: theme.textSecondary, ...typeScale.supporting },
  });
