import { formattingLocale } from '../../utils/dateFormatters';
import { EmptyState, HistoryArt } from '../EmptyState';
import { ForgeEntityName } from '../ui/ForgeEntityName';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { ForgeSheetScrollView } from '../ui/ForgeSheetScrollView';
import { ForgeCard, ForgeText as Text, ForgePressable as Pressable, Icon, Button } from '../ui';
import { HistorySetRow } from '../../screens/activeWorkout/HistorySetRow';
import { SetDetailsCard } from '../../screens/activeWorkout/SetDetailsCard';
import {
  effectiveTracking,
  trackingFieldLabel,
  trackingFields,
  usesShortDistance,
} from '../../domain/exercises/tracking';
import { exerciseSessions, type ExerciseSession } from '../../domain/exercises/progress';
import { isCompletedSet } from '../../domain/workouts/recordedSets';
import type { Workout, WorkoutExercise, WorkoutSet, TrackingType } from '../../types';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { useSettings } from '../../state/SettingsContext';
import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';

export function ExerciseHistory({
  exercise,
  workouts,
  excludeWorkoutId,
  onOpenWorkout,
  showAll: controlledShowAll,
  onShowAllChange,
  scrollOffset = 0,
  onScrollOffsetChange,
  contentTitle,
  presentation = 'sheet',
  bottomInset = 0,
  onPageScroll,
}: {
  contentTitle?: React.ReactNode;
  presentation?: 'sheet' | 'screen';
  bottomInset?: number;
  onPageScroll?: (offset: number) => void;
  exercise: WorkoutExercise;
  workouts: readonly Workout[];
  excludeWorkoutId?: string;
  onOpenWorkout?: (id: string) => void;
  showAll?: boolean;
  onShowAllChange?: (value: boolean) => void;
  scrollOffset?: number;
  onScrollOffsetChange?: (value: number) => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const { preferences: { units } } = useSettings();
  const focused = useIsFocused();
  const latestOffset = useRef(scrollOffset);
  const openingWorkout = useRef(false);
  const { height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [openSet, setOpenSet] = useState<{
    set: WorkoutSet;
    index: number;
    trackingType: TrackingType;
    shortDistance: boolean;
  } | null>(null);
  const page = presentation === 'screen';
  const showAll = controlledShowAll ?? expanded;
  const PreviewScroll = page ? ScrollView : ForgeSheetScrollView;
  const listRef = useRef<FlatList<ExerciseSession>>(null);
  const previewRef = useRef<ScrollView>(null);
  const restored = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const initialOffset = useRef(scrollOffset);
  useEffect(() => {
    if (!focused) return;
    openingWorkout.current = false;
    initialOffset.current = latestOffset.current;
    restored.current = false;
    const timer = setTimeout(restore, 250);
    return () => clearTimeout(timer);
  }, [focused]);
  const sessions = useMemo(
    () =>
      exerciseSessions(exercise, workouts)
        .filter((session) => session.workout.id !== excludeWorkoutId)
        .map((session) => ({
          ...session,
          exercises: session.exercises.filter((block) => block.sets.some(isCompletedSet)),
        }))
        .filter((session) => session.exercises.length > 0)
        .reverse(),
    [exercise, workouts, excludeWorkoutId],
  );
  const scrollList = (offset: number) => {
    if (showAll) listRef.current?.scrollToOffset({ offset, animated: false });
    else previewRef.current?.scrollTo({ y: offset, animated: false });
  };
  const restore = () => {
    if (restored.current || !initialOffset.current) return;
    // A browser keeps the offset of a hidden route, and scrolling to the offset a list already has sends no
    // event. Move one pixel, so the restoration is reported and FlatList refreshes its window.
    if (Platform.OS === 'web') scrollList(Math.max(0, initialOffset.current - 1));
    requestAnimationFrame(() => scrollList(initialOffset.current));
  };
  /** A finger on the list ends the restoration, even if the list was already in place and reported nothing. */
  const endRestore = () => {
    restored.current = true;
  };
  useEffect(() => {
    // Restore after sheet layout settles; early offsets can be clamped by the first list window.
    const timer = setTimeout(restore, 250);
    return () => clearTimeout(timer);
  }, [showAll]);
  const recordScroll = (offset: number) => {
    if (!mounted.current || !focused || openingWorkout.current) return;
    if (!restored.current && initialOffset.current > 0) {
      if (Math.abs(offset - initialOffset.current) > 1) {
        restore();
        return;
      }
      restored.current = true;
    }
    onScrollOffsetChange?.(offset);
    latestOffset.current = offset;
    onPageScroll?.(offset);
  };
  const renderSession = ({ workout, exercises }: ExerciseSession) => {
    return (
      <ForgeCard
        testID={`previous-session-card-${workout.id}`}
        variant={page ? 'base' : 'nested'}
        size="compact"
        style={styles.card}
      >
        <Pressable
          accessibilityRole={onOpenWorkout ? 'button' : undefined}
          accessibilityLabel={onOpenWorkout ? t('exercises.openWorkout', { name: workout.name }) : undefined}
          onPress={() => {
            if (!onOpenWorkout) return;
            // Hiding the route can emit a zero offset before focus updates.
            openingWorkout.current = true;
            onOpenWorkout(workout.id);
          }}
          style={[styles.header, styles.workoutAction]}
        >
          <View style={styles.copy}>
            <ForgeEntityName
              presentation={onOpenWorkout ? 'preview' : 'full'}
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {workout.name}
            </ForgeEntityName>
            <Text style={[styles.caption, { color: theme.textSecondary }]}>
              {new Date(workout.startedAt).toLocaleString(formattingLocale(), {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
          {onOpenWorkout ? (
            <Icon name="chevron-forward" size={18} color={theme.textSecondary} />
          ) : null}
        </Pressable>
        {exercises.map((block) => {
          const sets = block.sets
            .map((set, index) => ({ set, index }))
            .filter(({ set }) => isCompletedSet(set));
          return (
            <View key={block.id} style={styles.setTable}>
              {block.offSession ? (
                <Text
                  style={[styles.caption, { color: theme.textSecondary, paddingHorizontal: 14 }]}
                >
                  {t('exercises.offSession')}
                </Text>
              ) : null}
              <View style={[styles.setHeader, { borderBottomColor: theme.divider }]}>
                <Text style={[styles.setColumn, styles.caption, { color: theme.textSecondary }]}>
                  {t('exercises.setColumn')}
                </Text>
                {trackingFields[effectiveTracking(block)].map((kind) => (
                  <Text
                    key={kind}
                    style={[
                      styles.measurementColumn,
                      styles.caption,
                      { color: theme.textSecondary },
                    ]}
                  >
                    {trackingFieldLabel(effectiveTracking(block), kind, units, usesShortDistance(block))}
                  </Text>
                ))}
              </View>
              {sets.map(({ set, index }, visibleIndex) => (
                <View key={set.id}>
                  <HistorySetRow
                    set={set}
                    index={index}
                    compact
                    isLast={visibleIndex === sets.length - 1}
                    trackingType={effectiveTracking(block)}
                    shortDistance={usesShortDistance(block)}
                    onOpenDetails={() =>
                      setOpenSet({ set, index, trackingType: effectiveTracking(block), shortDistance: usesShortDistance(block) })
                    }
                  />
                </View>
              ))}
            </View>
          );
        })}
      </ForgeCard>
    );
  };
  return (
    <>
      {!sessions.length ? (
        <PreviewScroll
          {...(!page ? { dragToDismiss: false } : {})}
          style={page ? { flex: 1 } : undefined}
          contentContainerStyle={[
            styles.emptyContent,
            { paddingBottom: scaleUI(24) + bottomInset },
          ]}
          testID="exercise-history-empty-scroll"
        >
          {contentTitle}
          <EmptyState
            testID="exercise-history-empty"
            illustration={<HistoryArt />}
            title={t('exercises.noHistoryTitle')}
            subtitle={t('exercises.noHistorySubtitle')}
            style={styles.emptyState}
          />
        </PreviewScroll>
      ) : showAll ? (
        <View
          style={page ? { flex: 1, minHeight: 0 } : { height: height * 0.66, flexShrink: 1 }}
          testID="exercise-history-expanded"
        >
          <FlatList
            ref={listRef}
            ListHeaderComponent={<>{contentTitle}</>}
            style={{ flex: 1 }}
            data={sessions}
            keyExtractor={(item) => item.workout.id}
            renderItem={({ item }) => renderSession(item)}
            contentContainerStyle={[styles.content, { paddingBottom: scaleUI(24) + bottomInset }]}
            initialNumToRender={4}
            windowSize={5}
            maxToRenderPerBatch={4}
            onContentSizeChange={restore}
            onLayout={restore}
            onScrollBeginDrag={endRestore}
            onScroll={(event) => recordScroll(event.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}
          />
        </View>
      ) : (
        <PreviewScroll
          {...(!page ? { dragToDismiss: false } : {})}
          style={page ? { flex: 1 } : undefined}
          testID="previous-sessions-scroll"
          ref={previewRef}
          contentContainerStyle={[styles.content, { paddingBottom: scaleUI(24) + bottomInset }]}
          onContentSizeChange={restore}
          onLayout={restore}
          onScrollBeginDrag={endRestore}
          onScroll={(event) => recordScroll(event.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
        >
          {contentTitle}
          {sessions.slice(0, 3).map((session) => (
            <View key={session.workout.id}>{renderSession(session)}</View>
          ))}
          {sessions.length > 3 ? (
            <Button
              label={t('exercises.showMore', { count: sessions.length - 3 })}
              accessibilityLabel={t('exercises.showMoreSessions', { count: sessions.length - 3 })}
              variant="secondary"
              onPress={() => {
                initialOffset.current = 0;
                restored.current = false;
                onScrollOffsetChange?.(0);
                if (onShowAllChange) onShowAllChange(true);
                else setExpanded(true);
              }}
            />
          ) : null}
        </PreviewScroll>
      )}
      {openSet ? (
        <SetDetailsCard
          visible
          set={openSet.set}
          index={openSet.index}
          editable={false}
          onChange={() => undefined}
          onDelete={() => undefined}
          onDone={() => setOpenSet(null)}
          trackingType={openSet.trackingType}
          shortDistance={openSet.shortDistance}
        />
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  emptyContent: { flexGrow: 1, minHeight: scaleUI(320), paddingTop: scaleUI(24) },
  emptyState: { flex: 1, justifyContent: 'center', paddingVertical: scaleUI(24) },
  content: {
    paddingHorizontal: scaleUI(20),
    paddingTop: scaleUI(4),
    paddingBottom: scaleUI(24),
    gap: scaleUI(12),
  },
  card: { padding: 0, overflow: 'hidden' },
  header: {
    paddingHorizontal: scaleUI(16),
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleUI(8),
  },
  workoutAction: {
    minWidth: 0,
    minHeight: 52,
    paddingVertical: scaleUI(10),
  },
  copy: { flex: 1, minWidth: 0, gap: scaleUI(2) },
  title: { ...typeScale.cardTitle },
  caption: { ...typeScale.label },
  setTable: { paddingHorizontal: scaleUI(4), paddingBottom: scaleUI(4) },
  setHeader: {
    paddingHorizontal: scaleUI(12),
    minHeight: scaleUI(28),
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  setColumn: { width: 46, textAlign: 'center' },
  measurementColumn: { flex: 1, minWidth: 0, textAlign: 'center' },
});
