import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ForgeSegmentedSwitch } from '../ui';
import { ForgeSheetScrollView } from '../ui/ForgeSheetScrollView';
import { ExerciseProgressPanel } from './ExerciseProgressPanel';
import { ExerciseHistory } from './ExerciseHistory';
import { effectiveTracking, usesShortDistance } from '../../domain/exercises/tracking';
import {
  exerciseProgress,
  exerciseSessions,
  defaultMetricFor,
  metricsFor,
  progressInRange,
  type ProgressMetric,
} from '../../domain/exercises/progress';
import { useSettings } from '../../state/SettingsContext';
import { useT } from '../../state/LanguageContext';
import { runWhenIdle } from '../../utils/idle';
import { scaleUI } from '../../theme/scale';
import type { Workout, WorkoutExercise } from '../../types';

export type ExerciseInfoTab = 'info' | 'progress' | 'history';
export type ExerciseInfoHeader = {
  title: string;
  backLabel: string;
  onBack: () => void;
  backDisabled: boolean;
};
export type ExerciseInfoReview = {
  metric?: ProgressMetric;
  range?: string;
  expanded?: boolean;
  offset?: number;
};
const tabs = [
  { value: 'info', labelKey: 'exercises.tabInfo', icon: 'note' },
  { value: 'progress', labelKey: 'exercises.tabProgress', icon: 'activity' },
  { value: 'history', labelKey: 'common.history', icon: 'time' },
] as const;

export function ExerciseInfoTabs({
  exercise,
  workouts,
  info,
  contentTitle,
  excludeWorkoutId,
  onOpenWorkout,
  tab: controlledTab,
  onTabChange,
  review: controlledReview,
  onReviewChange,
  onHeaderChange,
  presentation = 'sheet',
  bottomInset = 0,
  onScrollOffsetChange,
}: {
  exercise: WorkoutExercise;
  workouts: readonly Workout[];
  info: React.ReactNode;
  contentTitle?: React.ReactNode;
  excludeWorkoutId?: string;
  onOpenWorkout?: (id: string) => void;
  tab?: ExerciseInfoTab;
  onTabChange?: (tab: ExerciseInfoTab) => void;
  review?: ExerciseInfoReview;
  onReviewChange?: (review: ExerciseInfoReview) => void;
  onHeaderChange?: (header: ExerciseInfoHeader | null) => void;
  presentation?: 'sheet' | 'screen';
  bottomInset?: number;
  onScrollOffsetChange?: (offset: number) => void;
}) {
  const { preferences } = useSettings();
  const t = useT();
  const [ownTab, setOwnTab] = useState<ExerciseInfoTab>('info');
  const tab = controlledTab ?? ownTab;
  const [ownReview, setOwnReview] = useState<ExerciseInfoReview>({});
  const review = controlledReview ?? ownReview;
  const latestReview = useRef(review);
  latestReview.current = review;
  const updateReview = (changes: ExerciseInfoReview) => {
    const next = { ...latestReview.current, ...changes };
    latestReview.current = next;
    if (onReviewChange) onReviewChange(next);
    else setOwnReview(next);
  };
  useLayoutEffect(() => {
    onHeaderChange?.(null);
  }, [onHeaderChange]);
  const mode = effectiveTracking(exercise);
  const metrics = metricsFor(mode);
  const metric =
    review.metric && metrics.includes(review.metric) ? review.metric : defaultMetricFor(mode);
  const range = review.range ?? '90';
  const sessions = useMemo(
    () =>
      exerciseSessions(exercise, workouts).filter(
        (session) => session.workout.id !== excludeWorkoutId,
      ),
    [exercise, workouts, excludeWorkoutId],
  );
  const points = useMemo(
    () => exerciseProgress(exercise, sessions, metric, preferences.exerciseProgressOverrides),
    [exercise, sessions, metric, preferences.exerciseProgressOverrides],
  );
  const visible = progressInRange(points, range === 'all' ? 'all' : Number(range));
  const page = presentation === 'screen';
  const focused = useIsFocused();
  const [prepared, setPrepared] = useState(false);
  useEffect(() => {
    // A page made ready behind the exercise list (see ExerciseBrowserScreen) does this once it opens.
    if (!page || !focused) return;
    const timer = setTimeout(() => {
      cancelIdle = runWhenIdle(() => setPrepared(true));
    }, 250);
    let cancelIdle: (() => void) | undefined;
    return () => {
      clearTimeout(timer);
      cancelIdle?.();
    };
  }, [page, focused, exercise.id]);
  // Info stays mounted once seen, so that its 3D animation does not start again each time.
  const infoSeen = useRef(false);
  if (tab === 'info') infoSeen.current = true;
  const ContentScroll = page ? ScrollView : ForgeSheetScrollView;
  return (
    <>
      <View style={styles.tabs}>
        <ForgeSegmentedSwitch
          options={tabs.map(({ value, labelKey, icon }) => ({ value, label: t(labelKey), icon }))}
          value={tab}
          onChange={(next) => {
            if (next === 'progress' && page) setPrepared(true);
            if (onTabChange) onTabChange(next);
            else setOwnTab(next);
          }}
          showLabels
          accessibilityLabel={t('exercises.information')}
        />
      </View>
      <View style={page ? styles.body : styles.sheetBody}>
        {page && infoSeen.current ? (
          <View
            pointerEvents={tab === 'info' ? 'auto' : 'none'}
            accessibilityElementsHidden={tab !== 'info'}
            importantForAccessibility={tab === 'info' ? 'auto' : 'no-hide-descendants'}
            aria-hidden={tab !== 'info'}
            style={tab === 'info' ? styles.scroll : styles.prepared}
          >
            {info}
          </View>
        ) : null}
        {tab === 'info' && !page ? (
          info
        ) : tab === 'history' ? (
          <ExerciseHistory
            contentTitle={contentTitle}
            presentation={presentation}
            bottomInset={bottomInset}
            onPageScroll={onScrollOffsetChange}
            exercise={exercise}
            workouts={workouts}
            excludeWorkoutId={excludeWorkoutId}
            onOpenWorkout={onOpenWorkout}
            showAll={review.expanded ?? false}
            onShowAllChange={(expanded) => updateReview({ expanded })}
            scrollOffset={review.offset ?? 0}
            onScrollOffsetChange={(offset) => updateReview({ offset })}
          />
        ) : null}
        {tab === 'progress' || (page && prepared) ? (
          <View
            testID="exercise-progress-prepared"
            pointerEvents={tab === 'progress' ? 'auto' : 'none'}
            accessibilityElementsHidden={tab !== 'progress'}
            importantForAccessibility={tab === 'progress' ? 'auto' : 'no-hide-descendants'}
            aria-hidden={tab !== 'progress'}
            style={tab === 'progress' ? (page ? styles.scroll : styles.sheetBody) : styles.prepared}
          >
            <ContentScroll
              {...(!page ? { dragToDismiss: false } : {})}
              testID="exercise-progress-content"
              style={page ? styles.scroll : undefined}
              contentContainerStyle={[
                styles.content,
                !visible.some((point) => !point.excluded) && { flexGrow: 1 },
                { paddingBottom: scaleUI(32) + bottomInset },
              ]}
              scrollEventThrottle={16}
              onScroll={(event) => {
                if (tab === 'progress') onScrollOffsetChange?.(event.nativeEvent.contentOffset.y);
              }}
            >
              {tab === 'progress' ? contentTitle : null}
              <ExerciseProgressPanel
                key={`${exercise.id}:${metric}:${range}`}
                points={visible}
                sessions={sessions}
                metric={metric}
                metrics={metrics}
                mode={mode}
                range={range}
                units={preferences.units}
                shortDistance={usesShortDistance(exercise)}
                hasHistory={points.length > 0}
                onMetricChange={(metric) => updateReview({ metric })}
                onRangeChange={(range) => updateReview({ range })}
              />
            </ContentScroll>
          </View>
        ) : null}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  tabs: { paddingHorizontal: scaleUI(20), paddingBottom: scaleUI(14) },
  body: { flex: 1, position: 'relative' },
  sheetBody: { flexShrink: 1 },
  prepared: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: 0 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: scaleUI(20), paddingTop: scaleUI(12), gap: scaleUI(16) },
});
