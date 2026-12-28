import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppScreen, ForgeCard, ForgeText, Icon } from '../../components/ui';
import { taxonomyText } from '../../i18n/taxonomy';
import { useT } from '../../state/LanguageContext';
import { useSettings } from '../../state/SettingsContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { usePlans } from '../../state/PlansContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { spacing, typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import type { RootStackParamList } from '../../types';
import { workoutTypeIcon, workoutTypeUsage } from '../../domain/workouts/workoutTypeMetadata';
import { countWorkoutSets } from '../../domain/workouts/presentation';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { SettingsRow } from './SettingsRow';
import { dateFormatter } from '../../utils/dateFormatters';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkoutTypeUsage'>;
type UsageRow = { id: string; name: string; subtitle: string };

export function WorkoutTypeUsageScreen({ navigation, route }: Props) {
  const theme = useForgeTheme();
  const t = useT();
  const { bottom } = useSafeAreaInsets();
  const { preferences } = useSettings();
  const { completedWorkouts } = useWorkouts();
  const { plans, standaloneRoutines } = usePlans();
  const [elevated, setElevated] = useState(false);
  const type = preferences.workoutTypes.find((type) => type.id === route.params.workoutTypeId);
  const workouts = route.params.kind === 'workouts';
  const dates = dateFormatter({ day: 'numeric', month: 'short', year: 'numeric' });
  const rows = useMemo<UsageRow[]>(() => {
    if (!type) return [];
    const usage = workoutTypeUsage(type, completedWorkouts, plans, standaloneRoutines);
    return workouts
      ? usage.workouts.map((workout) => ({
          id: workout.id,
          name: workout.name,
          subtitle: `${dates.format(workout.completedAt ?? workout.startedAt)} · ${t('common.setCount', { count: countWorkoutSets(workout) })}`,
        }))
      : usage.routines.map(({ routine, planName }) => ({
          id: routine.id,
          name: routine.name,
          subtitle: `${planName ?? t('workoutTypeEditor.standaloneRoutine')} · ${t('common.exerciseCount', { count: routine.exercises.length })}`,
        }));
  }, [type, completedWorkouts, plans, standaloneRoutines, workouts, dates, t]);
  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen}>
        <SettingsDetailHeader
          title={workouts ? t('workoutTypeEditor.savedWorkouts') : t('common.routines')}
          navigation={navigation}
          backAccessibilityLabel={t('workoutTypeEditor.backToType')}
          elevated={elevated}
        />
        <FlatList
          testID="workout-type-usage-list"
          data={rows}
          keyExtractor={(row) => row.id}
          initialNumToRender={10}
          contentContainerStyle={[styles.content, { paddingBottom: scaleUI(40) + bottom }]}
          onScroll={(event) => setElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
          ListHeaderComponent={
            type ? (
              <ForgeText style={[typeScale.sectionTitle, { color: theme.textPrimary }]}>
                {taxonomyText(t, 'workoutTypes', type.name)}
              </ForgeText>
            ) : null
          }
          renderItem={({ item }) => (
            <ForgeCard>
              <SettingsRow
                title={item.name}
                subtitle={item.subtitle}
                disclosure
                leading={
                  <Icon
                    name={type ? workoutTypeIcon(type) : 'fitness-outline'}
                    size={26}
                    color={type?.color ?? theme.textSecondary}
                  />
                }
                accessibilityLabel={workouts
                  ? t('workoutTypeEditor.openWorkout', { name: item.name })
                  : t('workoutTypeEditor.openRoutine', { name: item.name })}
                onPress={() =>
                  workouts
                    ? navigation.navigate('WorkoutDetails', {
                        workoutId: item.id,
                        backAccessibilityLabel: t('workoutTypeEditor.backToTypeWorkouts'),
                      })
                    : navigation.navigate('RoutineEditor', { mode: 'view', routineId: item.id })
                }
              />
            </ForgeCard>
          )}
          ListEmptyComponent={
            <ForgeText style={[typeScale.body, { color: theme.textSecondary }]}>
              {type
                ? workouts ? t('workoutTypeEditor.noWorkouts') : t('workoutTypeEditor.noRoutines')
                : t('workoutTypeEditor.unavailable')}
            </ForgeText>
          }
        />
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: spacing.screen, paddingTop: spacing.screen, gap: scaleUI(14) },
});
