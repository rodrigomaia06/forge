import { scaleUI } from '../theme/scale';
import { useForgeDetailHeading } from '../components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppScreen,
  MissingRecordScreen,
  ForgeActionSheet,
  ForgeConfirmationDialog,
  ForgeText as Text,
  ForgeBackButton,
  HeaderAction,
  HeaderEdge,
  selectionHaptic,
  useAfterSheetClose,
} from '../components/ui';
import { WorkoutSummaryCard } from '../components/WorkoutSummaryCard';
import { ReadOnlyExerciseSection } from './activeWorkout/ExerciseSection';
import { useWorkouts } from '../state/WorkoutContext';
import { exercisesWithHistoricalPrevious } from '../domain/workouts/nextSessionTargets';
import { useT } from '../state/LanguageContext';
import { useSettings } from '../state/SettingsContext';
import { useShareItem } from '../utils/useShareItem';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { typeScale } from '../theme/tokens';
import type { RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkoutDetails'>;

export function WorkoutDetailsScreen({ navigation, route }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const { ready, completedWorkouts, deleteCompletedWorkout } = useWorkouts();
  const { preferences } = useSettings();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const { runAfterClose, onClosed: onOptionsClosed } = useAfterSheetClose();
  const { share: shareItem, notice: shareNotice } = useShareItem();
  const { runAfterClose: runAfterShareClose, onClosed: onShareClosed } = useAfterSheetClose();
  const [headerElevated, setHeaderElevated] = useState(false);
  const workout = completedWorkouts.find((item) => item.id === route.params.workoutId);
  // "Previous" is derived live from earlier sessions so imported/legacy workouts
  // (which never stored it) still show the prior set values in History.
  const exercises = React.useMemo(
    () => (workout ? exercisesWithHistoricalPrevious(workout, completedWorkouts) : []),
    [workout, completedWorkouts],
  );
  const { headerTitle, contentTitle } = useForgeDetailHeading(workout?.name ?? t('common.workout'), 'workout-details-name');
  const returnDestination = route.params.returnTo ?? 'History';
  const returnToHistory = (): void => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('MainTabs', { screen: returnDestination });
  };
  if (!ready)
    return (
      <AppScreen backgroundColor={theme.background}>
        <View style={styles.center}>
          <Text style={styles.muted}>{t('history.loading')}</Text>
        </View>
      </AppScreen>
    );
  if (!workout)
    return (
      <MissingRecordScreen
        title={t('history.notFound')}
        backLabel={t('history.backToHistory')}
        onBack={() => {
          selectionHaptic();
          returnToHistory();
        }}
      />
    );
  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <ForgeBackButton
            accessibilityLabel={
              route.params.backAccessibilityLabel ??
              (returnDestination === 'ActiveWorkout' ? t('history.backToWorkout') : t('history.backToHistory'))
            }
            onPress={() => {
              returnToHistory();
            }}
          />
          {headerElevated ? <HeaderEdge /> : null}
          {headerTitle}
          <HeaderAction
            accessibilityLabel={t('history.options')}
            icon="ellipsis-horizontal"
            iconSize={20}
            iconOnly
            // Match the back button's circular surface so the two header
            // controls read as peers (the borderless-dark rule drops the border
            // in Dark, exactly as it does for Back).
            style={{
              backgroundColor: theme.colorScheme === 'dark' ? theme.surfaceMuted : theme.surfaceElevated,
              borderColor: theme.border,
            }}
            onPress={() => { selectionHaptic(); setOptionsOpen(true); }}
          />
        </View>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomInset }]}
          showsVerticalScrollIndicator={false}
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          {contentTitle}
          <WorkoutSummaryCard
            showName={false}
            testID="workout-details-summary"
            workout={workout}
            workoutTypes={preferences.workoutTypes}
          />
          <View style={styles.exerciseList}>
            {exercises.map((exercise) => (
              <ReadOnlyExerciseSection key={exercise.id} exercise={exercise} workoutId={workout.id} />
            ))}
          </View>
        </ScrollView>
        <ForgeActionSheet
          visible={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          onClosed={onOptionsClosed}
          accessibilityLabel={t('history.closeOptions')}
          title={t('history.options')}
          actions={[
            { label: t('history.shareWorkout'), icon: 'share', onPress: () => runAfterClose(() => setShareOpen(true)) },
            { label: t('history.editWorkout'), icon: 'note', onPress: () => navigation.navigate('HistoryWorkoutEditor', { mode: 'edit', workoutId: workout.id }) },
            // Confirm only after the options sheet has dismissed; iOS drops a
            // Modal presented while another is still closing.
            { label: t('history.deleteWorkout'), icon: 'trash', tone: 'destructive', onPress: () => runAfterClose(() => setConfirmDelete(true)) },
          ]}
        />
        <ForgeActionSheet
          visible={shareOpen}
          onClose={() => setShareOpen(false)}
          onClosed={onShareClosed}
          accessibilityLabel={t('history.closeShare')}
          title={t('history.shareWorkout')}
          actions={[
            // Image capture cannot work on web, so the entry is not offered there.
            ...(Platform.OS === 'web' ? [] : [{ label: t('history.shareImage'), icon: 'image' as const, onPress: () => runAfterShareClose(() => navigation.navigate('WorkoutShareImage', { workoutId: workout.id })) }]),
            { label: t('history.shareFile'), icon: 'share', onPress: () => runAfterShareClose(() => shareItem({ kind: 'workout', id: workout.id })) },
          ]}
        />
        <ForgeConfirmationDialog
          visible={confirmDelete}
          title={t('history.deleteTitle')}
          message={`${workout.name}\n\n${t('history.deleteMessage')}`}
          cancelLabel={t('common.cancel')}
          confirmLabel={t('history.deleteWorkout')}
          confirmTone="destructive"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            deleteCompletedWorkout(workout.id);
            returnToHistory();
          }}
        />
      </View>
      {shareNotice}
    </AppScreen>
  );
}

const createStyles = (theme: import('../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    header: {
      position: 'relative',
      zIndex: 2,
      minHeight: 70,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: scaleUI(20),
      paddingVertical: scaleUI(12),
      gap: scaleUI(12),
      backgroundColor: theme.background,
    },
    headerCopy: {
      // A flex middle column (not an absolute overlay) so the title truncates in
      // the space between the back button and the action pill — its width scales
      // with however many actions the pill holds, instead of a fixed reservation
      // that a third action would overlap.
      flex: 1,
      minWidth: 0,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: { color: theme.ink, ...typeScale.headerTitle, textAlign: 'center' },
    // Details are presented above the tab navigator, so they do not reserve
    // space for the floating primary dock.
    scroll: { flex: 1 },
    content: { padding: 16, paddingBottom: 32, gap: 12 },
    exerciseList: { gap: 10 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
    muted: { color: theme.slate, ...typeScale.label },
  });
