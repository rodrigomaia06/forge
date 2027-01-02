import { useSetRowLayout } from './useSetRowLayout';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { effectiveTracking } from '../../domain/exercises/tracking';
import { scheduleOnRN } from 'react-native-worklets';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { runWhenIdle } from '../../utils/idle';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  Button, ForgeText as Text, ForgeExerciseName, Icon, pressedFeedback, UnilateralBadge,
} from '../../components/ui';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { forgeMotion, useForgeReducedMotion, useRowReflow } from '../../theme/motion';
import { swipeRevealSettle, swipeRevealShouldOpen } from '../../components/ui/swipeReveal';
import {
  animateLayout,
  animateSetRemoval,
  errorHaptic,
  lightHaptic,
  mediumHaptic,
  selectionHaptic,
} from './activeWorkoutFeedback';
import { CompletionCheck } from './CompletionCheck';
import { SwipeableSetRow } from './SwipeableSetRow';
import { setFieldText, sideCompletionChanges } from './SetRow';
import { SetDetailsCard } from './SetDetailsCard';
import { ExerciseOptionsSheet } from './WorkoutSheets';
import { ExerciseOptionsController } from './ExerciseOptionsController';
import { useSettings } from '../../state/SettingsContext';
import type { ExerciseSectionProps } from './activeWorkoutTypes';
import type { RootNavigationProp, WorkoutExercise, WorkoutSet } from '../../types';
import { measurementText, previousMeasurementSummary, trackingFieldLabel, trackingFields, usesShortDistance } from '../../domain/exercises/tracking';
import { isUnilateralExercise } from '../../domain/exercises/laterality';
import { exerciseCatalogById } from '../../data/exerciseCatalog';
import { useWorkouts } from '../../state/WorkoutContext';
import { hasNextSessionTarget, setTagPresentation } from '../../domain/workouts/setPresentation';
import { HistorySetRow, recordedFieldText } from './HistorySetRow';
import { useExerciseText, useT } from '../../state/LanguageContext';

export const ExerciseSection = React.memo(function ExerciseSection({
  exercise,
  addSet,
  removeSet,
  duplicateSet,
  removeExercise,
  updateExercise,
  onTrackingChange,
  onOpenExerciseOptions,
  addWarmupSets,
  updateSet,
  toggleSet,
  onSetCompleted,
  onSetSideCompleted,
  deleteRevealed,
  onDeleteRevealChange,
  size = 'standard',
  dragHandle,
  testID,
  collapsible = false,
  forceCollapsed = false,
  swipeEnabled = true,
  showMoreOptions = true,
  onReplaceExercise,
  showCatalogMetadata = false,
  showSetCompletion = true,
  setTargetMode = 'next-session',
  showWarmupSets = false,
  onSetInputFocus,
  glide = false,
}: ExerciseSectionProps) {
  const theme = useForgeTheme();
  const reducedMotion = useForgeReducedMotion();
  const reflow = useRowReflow();
  // Every view between the card and its rows takes the same transition, or a clip edge or the red
  // behind the card would jump ahead of them. Elsewhere iOS keeps its layout animation.
  const glideLayout = glide ? reflow : undefined;
  // Web measures a transition in page coordinates, so the card's nested boxes would add theirs up.
  const boxLayout = Platform.OS === 'web' ? undefined : glideLayout;
  const animateRows = (): void => { if (!glide) animateLayout(reducedMotion); };
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const exerciseText = useExerciseText();
  const exerciseName = exerciseText.name(exercise);
  const deleteActionWidth = 64;
  const [optionsRequest, setOptionsRequest] = useState(0);
  const [openSetId, setOpenSetId] = useState<string | null>(null);
  // Guards against a rapid double-tap on a set's completion control reading the
  // stale pre-toggle state and starting the rest timer / recording a sample twice.
  const lastToggleAtRef = useRef<Record<string, number>>({});
  const [expanded, setExpanded] = useState(!collapsible);
  // The sets of the last commit: a row that is not among them was just added.
  const shownSetIds = useRef(new Set(exercise.sets.map((set) => set.id)));
  useEffect(() => {
    shownSetIds.current = new Set(exercise.sets.map((set) => set.id));
  }, [exercise.sets]);
  const cardTranslateX = useSharedValue(deleteRevealed ? -deleteActionWidth : 0);
  const cardOpen = useSharedValue(deleteRevealed);
  const suppressDeletePress = useRef(false);
  const [deletePressed, setDeletePressed] = useState(false);
  const catalogMetadata = showCatalogMetadata
    ? exerciseText.metadata(exercise.exerciseSnapshot)
    : null;
  const { completedWorkouts } = useWorkouts();
  const trackingType = effectiveTracking(exercise);
  const shortDistance = usesShortDistance(exercise);
  const { preferences } = useSettings();
  const { stacked, widths, onLayout: onTableLayout, probe: tableProbe } = useSetRowLayout(
    trackingFields[trackingType].map((kind) => ({
      header: trackingFieldLabel(trackingType, kind, preferences.units, shortDistance),
      values: exercise.sets.map((set) => setFieldText(set, kind, preferences.units, shortDistance, setTargetMode)),
      baseWidth: scaleUI(setTargetMode === 'routine' && kind === 'duration' ? 92 : 60),
    })),
    exercise.sets.map((set) => previousMeasurementSummary(set, preferences.units, shortDistance) || '—'),
    showSetCompletion,
  );
  // Unilateral exercises complete per side. Prefer the workout-owned snapshot,
  // falling back to the catalog for exercises added before laterality was captured.
  const unilateral = isUnilateralExercise(exercise)
    || exerciseCatalogById.get(exercise.exerciseId ?? '')?.laterality === 'unilateral';
  const leadSideKey = exercise.exerciseId ?? exercise.exerciseSnapshot?.id;
  const leadSide = (leadSideKey ? preferences.exerciseLeadSide[leadSideKey] : undefined) ?? 'left';
  // Keep the live grid stable. A missing prior value is meaningful information,
  // not a reason to move all measurement fields into a different column.
  const showPrevious = true;
  const openOptions = (): void => {
    selectionHaptic();
    Keyboard.dismiss();
    if (onOpenExerciseOptions) onOpenExerciseOptions(exercise);
    else setOptionsRequest((current) => current + 1);
  };

  useEffect(() => {
    cardOpen.value = deleteRevealed;
    cardTranslateX.value = reducedMotion
      ? (deleteRevealed ? -deleteActionWidth : 0)
      : withSpring(deleteRevealed ? -deleteActionWidth : 0, forgeMotion.swipeSpring);
  }, [cardOpen, cardTranslateX, deleteActionWidth, deleteRevealed, reducedMotion]);

  useEffect(() => {
    setExpanded(!collapsible);
  }, [collapsible]);

  useEffect(() => {
    if (forceCollapsed) setExpanded(false);
  }, [forceCollapsed]);

  const settleCard = (shouldOpen: boolean): void => {
    if (shouldOpen !== deleteRevealed) {
      mediumHaptic();
      onDeleteRevealChange(exercise.id, shouldOpen);
    } else {
      cardTranslateX.value = reducedMotion
        ? (shouldOpen ? -deleteActionWidth : 0)
        : withSpring(shouldOpen ? -deleteActionWidth : 0, forgeMotion.swipeSpring);
    }
    requestAnimationFrame(() => {
      suppressDeletePress.current = false;
    });
  };

  const beginCardSwipe = (): void => {
    suppressDeletePress.current = true;
  };

  // Always clear the press guard when the gesture ends OR is cancelled (e.g. the
  // routine editor's draggable list takes over the touch, so onEnd never fires).
  // Without this the guard stays latched true and the revealed Delete press is
  // silently swallowed — the exercise never deletes.
  const clearDeletePressGuard = (): void => {
    requestAnimationFrame(() => {
      suppressDeletePress.current = false;
    });
  };

  const cardGesture = Gesture.Pan()
    .enabled(swipeEnabled)
    // Whichever axis clears 16 pt first wins: a horizontal-dominant drag reveals
    // delete, a vertical-dominant one falls through to the list scroll. Matching
    // the thresholds keeps a real left-swipe from being mistaken for a scroll,
    // while a vertical drag still fails here before this recognizer pins scroll.
    .activeOffsetX([-16, 16])
    .failOffsetY([-16, 16])
    .onStart(() => {
      scheduleOnRN(beginCardSwipe);
    })
    .onUpdate((gesture) => {
      if (!cardOpen.value && gesture.translationX >= 0) return;
      const base = cardOpen.value ? -deleteActionWidth : 0;
      const next = Math.max(-deleteActionWidth, Math.min(0, base + gesture.translationX));
      cardTranslateX.value = next;
    })
    .onEnd((gesture) => {
      const offset = (cardOpen.value ? -deleteActionWidth : 0) + gesture.translationX;
      const shouldOpen = swipeRevealShouldOpen(offset, gesture.velocityX, deleteActionWidth, 42 / deleteActionWidth);
      cardTranslateX.value = swipeRevealSettle(shouldOpen ? -deleteActionWidth : 0, gesture.velocityX, reducedMotion);
      scheduleOnRN(settleCard, shouldOpen);
    })
    .onFinalize(() => {
      scheduleOnRN(clearDeletePressGuard);
    });
  const swipeContentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cardTranslateX.value }],
  }));

  return (
    <GestureDetector gesture={cardGesture}>
      {/* The whole revealed surface (rounded corners included) tints on press,
          matching the dashboard tile / live-workout delete, rather than only the
          fixed-width button filling part of the red. */}
      <Animated.View
        layout={boxLayout}
        testID={testID}
        style={[styles.exerciseSwipe, deletePressed && { backgroundColor: theme.destructiveSurfacePressed }]}
      >
        <View
          style={[
            styles.deleteExerciseActionLayer,
            { pointerEvents: deleteRevealed ? 'auto' : 'none' },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('live.deleteNamed', { name: exerciseName })}
            onPressIn={() => setDeletePressed(true)}
            onPressOut={() => setDeletePressed(false)}
            onPress={() => {
              if (suppressDeletePress.current) return;
              errorHaptic();
              animateRows();
              removeExercise(exercise.id);
              onDeleteRevealChange(exercise.id, false);
            }}
            style={styles.deleteExerciseAction}
          >
            <Icon name="trash" size={20} color={theme.textDestructive} />
            <Text style={styles.deleteExerciseText}>{t('common.delete')}</Text>
          </Pressable>
        </View>
        <Animated.View
          layout={boxLayout}
          style={[
            styles.exerciseSwipeContent,
            swipeContentStyle,
          ]}
        >
          <Animated.View
            layout={boxLayout}
            style={[
              styles.exerciseCard,
              collapsible && styles.collapsibleExerciseCard,
              size === 'large' && styles.exerciseCardLarge,
            ]}
          >
            {collapsible ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(expanded ? 'live.collapseNamed' : 'live.expandNamed', { name: exerciseName })}
                accessibilityState={{ expanded }}
                unstable_pressDelay={80}
                onPress={() => {
                  selectionHaptic();
                  animateRows();
                  setExpanded((current) => !current);
                }}
                style={({ pressed }) => [
                  styles.exerciseHeader,
                  styles.collapsibleExerciseHeader,
                  pressed && pressedFeedback,
                ]}
              >
                {dragHandle}
                <View style={styles.collapsibleExerciseCopy}>
                  <View style={styles.exerciseNameRow}>
                    <ForgeExerciseName style={[styles.exerciseName, styles.collapsibleExerciseName]}>
                      {exerciseName}
                    </ForgeExerciseName>
                    {unilateral ? <UnilateralBadge /> : null}
                    {exercise.offSession ? <OffSessionBadge /> : null}
                    {exercise.note?.trim() ? (
                      <Icon accessibilityLabel={t('live.hasComment')} name="comment" size={15} color={theme.slate} />
                    ) : null}
                  </View>
                  <Text style={styles.collapsibleExerciseMeta}>
                    {t('common.setCount', { count: exercise.sets.length })}
                  </Text>
                </View>
                {showMoreOptions && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('live.moreOptions', { name: exerciseName })}
                    onPress={openOptions}
                    style={({ pressed }) => [styles.moreButton, pressed && pressedFeedback]}
                  >
                    <Icon name="ellipsis-horizontal" size={20} color={theme.ink} />
                  </Pressable>
                )}
                <View style={[styles.collapsibleChevron, styles.pointerEventsNone]}>
                  <Icon
                    name={expanded ? 'chevron-down' : 'chevron-forward'}
                    size={20}
                    color={theme.slate}
                  />
                </View>
              </Pressable>
            ) : (
              <View style={[styles.exerciseHeader, catalogMetadata && styles.exerciseHeaderWithMetadata, size === 'large' && styles.exerciseHeaderLarge]}>
                {dragHandle}
                <View style={styles.exerciseCopy}>
                  <View style={styles.exerciseNameRow}>
                    <ForgeExerciseName style={[styles.exerciseName, size === 'large' && styles.exerciseNameLarge]}>
                      {exerciseName}
                    </ForgeExerciseName>
                    {unilateral ? <UnilateralBadge /> : null}
                    {exercise.offSession ? <OffSessionBadge /> : null}
                    {exercise.note?.trim() ? (
                      <Icon accessibilityLabel={t('live.hasComment')} name="comment" size={16} color={theme.slate} />
                    ) : null}
                  </View>
                  {catalogMetadata && (
                    <Text style={styles.exerciseMetadata}>
                      {catalogMetadata}
                    </Text>
                  )}
                </View>
                {showMoreOptions && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('live.moreOptions', { name: exerciseName })}
                    onPress={openOptions}
                    style={({ pressed }) => [styles.moreButton, pressed && pressedFeedback]}
                  >
                    <Icon name="ellipsis-horizontal" size={20} color={theme.ink} />
                  </Pressable>
                )}
              </View>
            )}
            {(!collapsible || expanded) && (
              <View style={collapsible ? styles.collapsibleExerciseBody : undefined}>
                <View onLayout={onTableLayout}>{tableProbe}{!stacked ? <View style={[styles.setHeader, size === 'large' && styles.setHeaderLarge]}>
                  <Text style={[styles.setHeaderText, styles.setColumn]}>{t('live.columnSet')}</Text>
                  <Text style={[styles.setHeaderText, styles.previousColumn]}>{t('live.columnPrevious')}</Text>
                  {trackingFields[trackingType].map((kind, column) => (
                    <Text key={kind} style={[styles.setHeaderText, { width: widths[column] }, styles.inputHeader]}>{trackingFieldLabel(trackingType, kind, preferences.units, shortDistance)}</Text>
                  ))}
                  {showSetCompletion ? <View style={styles.checkColumn} /> : null}
                </View> : null}</View>
                {exercise.sets.map((set, setIndex) => (
                  <Animated.View key={set.id} layout={glideLayout}>
                  <SwipeableSetRow
                    set={set}
                    index={setIndex}
                    entering={!shownSetIds.current.has(set.id)}
                    onDuplicate={duplicateSet ? () => duplicateSet(exercise.id, set.id) : undefined}
                    onChange={(changes) => updateSet(exercise.id, set.id, changes)}
                    onToggle={() => {
                      const now = Date.now();
                      // Ignore a second tap within the render window; it would read
                      // the stale `set.completed` and double-fire the rest timer.
                      if (now - (lastToggleAtRef.current[set.id] ?? 0) < 300) return;
                      lastToggleAtRef.current[set.id] = now;
                      lightHaptic();
                      toggleSet(exercise.id, set.id);
                      // The rest timer must observe the completed transition,
                      // not the pre-toggle state; unchecking never restarts it.
                      if (!set.completed) onSetCompleted(exercise);
                    }}
                    unilateral={unilateral}
                    leadSide={leadSide}
                    onSetSides={(nextSides) => {
                      lightHaptic();
                      const prevSides = set.sideCompletion ?? { left: false, right: false };
                      const prevCount = (prevSides.left ? 1 : 0) + (prevSides.right ? 1 : 0);
                      const nextCount = (nextSides.left ? 1 : 0) + (nextSides.right ? 1 : 0);
                      const bothDone = nextSides.left && nextSides.right;
                      updateSet(exercise.id, set.id, sideCompletionChanges(nextSides));
                      // The between-sets rest starts only as the second side lands the
                      // completion; the first side starts the shorter between-sides rest.
                      if (bothDone && !set.completed) onSetCompleted(exercise);
                      else if (nextCount === 1 && prevCount === 0) onSetSideCompleted?.(exercise);
                    }}
                    onDelete={() => {
                      errorHaptic();
                      if (!glide) animateSetRemoval(reducedMotion);
                      removeSet(exercise.id, set.id);
                    }}
                    deleteRevealed={openSetId === set.id}
                    onDeleteRevealChange={(revealed) => setOpenSetId(revealed ? set.id : null)}
                    showCompletion={showSetCompletion}
                    showPrevious={showPrevious}
                    trackingType={trackingType}
                    shortDistance={shortDistance}
                    setTargetMode={setTargetMode}
                    layout={{ stacked, widths }}
                    onInputFocus={onSetInputFocus}
                  />
                  </Animated.View>
                ))}
                <Animated.View layout={glideLayout}>
                <Button
                  accessibilityLabel={t('live.addSetTo', { name: exerciseName })}
                  label={t('live.addSet')}
                  icon="add"
                  iconSize={16}
                  variant="ghost"
                  haptic="none"
                  onPress={() => {
                    lightHaptic();
                    // Ease the new row in, mirroring the animated set removal so
                    // the list does not jump when a set is added.
                    animateRows();
                    addSet(exercise.id);
                  }}
                  style={[styles.addSet, size === 'large' && styles.addSetLarge]}
                />
                </Animated.View>
              </View>
            )}
            {showMoreOptions && !onOpenExerciseOptions && optionsRequest > 0 ? (
              <ExerciseOptionsController
                exercise={exercise}
                openRequest={optionsRequest}
                onTrackingChange={onTrackingChange}
                updateExercise={updateExercise}
                removeExercise={removeExercise}
                addWarmupSets={showWarmupSets ? addWarmupSets : undefined}
                onReplaceExercise={onReplaceExercise}
                glide={glide}
              />
            ) : null}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});

export function ReadOnlyExerciseSection({
  exercise,
  showCompletion = true,
  workoutId,
  showOptions = !!workoutId,
}: {
  exercise: WorkoutExercise;
  /** Recorded workouts show a completion tick; routine Visualize has none. */
  showCompletion?: boolean;
  /** Enables read-only exercise actions when rendered inside workout history. */
  workoutId?: string;
  showOptions?: boolean;
}) {
  const theme = useForgeTheme();
  const { preferences } = useSettings();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useForgeReducedMotion();
  const t = useT();
  const exerciseText = useExerciseText();
  const exerciseName = exerciseText.name(exercise);
  const [expanded, setExpanded] = useState(false);
  const [openSetIndex, setOpenSetIndex] = useState<number | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false);
  const [restorePreviousSessions, setRestorePreviousSessions] = useState(false);
  const [previousSessionPushStarted, setPreviousSessionPushStarted] = useState(false);
  // Restore in place (no pop-up) when returning from a pushed workout detail.
  const [optionsRestoreInstant, setOptionsRestoreInstant] = useState(false);
  const { completedWorkouts } = useWorkouts();
  const navigation = useNavigation<RootNavigationProp>();
  const screenIsFocused = useIsFocused();
  const openSet = openSetIndex === null ? null : exercise.sets[openSetIndex];
  const trackingType = effectiveTracking(exercise);
  const shortDistance = usesShortDistance(exercise);
  const { stacked, widths, onLayout: onTableLayout, probe: tableProbe } = useSetRowLayout(
    trackingFields[trackingType].map((kind) => ({
      header: trackingFieldLabel(trackingType, kind, preferences.units, shortDistance),
      values: exercise.sets.map((set) => recordedFieldText(set, kind, preferences.units, shortDistance)),
      baseWidth: 60,
    })),
    exercise.sets.map((set) => previousMeasurementSummary(set, preferences.units, shortDistance) || '—'),
    showCompletion,
  );
  const unilateral = isUnilateralExercise(exercise)
    || exerciseCatalogById.get(exercise.exerciseId ?? '')?.laterality === 'unilateral';

  useEffect(() => {
    if (!screenIsFocused) {
      if (previousSessionPushStarted) setPreviousSessionPushStarted(false);
      return;
    }
    if (restorePreviousSessions && !previousSessionPushStarted) {
      return runWhenIdle(() => {
        setOptionsRestoreInstant(true);
        setOptionsVisible(true);
        setRestorePreviousSessions(false);
      });
    }
  }, [previousSessionPushStarted, restorePreviousSessions, screenIsFocused]);

  return (
    <View testID={`history-exercise-${exercise.id}`} style={styles.readOnlyExerciseCard}>
      <View style={styles.readOnlyExerciseHeaderRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(expanded ? 'live.collapseNamed' : 'live.expandNamed', { name: exerciseName })}
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        unstable_pressDelay={80}
        onPress={() => {
          selectionHaptic();
          animateLayout(reducedMotion);
          setExpanded((current) => !current);
        }}
        style={[styles.readOnlyExerciseHeader, styles.readOnlyExerciseHeaderPressable]}
      >
        <View style={styles.readOnlyExerciseCopy}>
          <View style={styles.readOnlyExerciseTitleRow}>
            <View style={styles.readOnlyExerciseNameRow}>
              <ForgeExerciseName style={styles.readOnlyExerciseName}>
                {exerciseName}
              </ForgeExerciseName>
              {unilateral ? <UnilateralBadge /> : null}
              {exercise.offSession ? <OffSessionBadge /> : null}
              {exercise.note?.trim() ? (
                <Icon accessibilityLabel={t('live.hasComment')} name="comment" size={15} color={theme.slate} />
              ) : null}
            </View>
            <Text style={styles.readOnlyExerciseCount}>
              {t('common.setCount', { count: exercise.sets.length })}
            </Text>
          </View>
        </View>
        <Icon
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={20}
          color={theme.slate}
        />
      </Pressable>
      {showOptions ? <Pressable accessibilityRole="button" accessibilityLabel={t('live.moreOptions', { name: exerciseName })} onPress={() => { selectionHaptic(); setOptionsRestoreInstant(false); setOptionsOpen(true); setOptionsVisible(true); }} style={styles.readOnlyMoreButton}><Icon name="ellipsis-horizontal" size={20} color={theme.ink} /></Pressable> : null}
      </View>
      {expanded && (
        <View style={styles.readOnlySets}>
          <View onLayout={onTableLayout}>{tableProbe}{!stacked ? <View style={styles.setHeader}>
            <Text style={[styles.setHeaderText, styles.setColumn]}>{t('live.columnSet')}</Text>
            <Text style={[styles.setHeaderText, styles.previousColumn]}>{t('live.columnPrevious')}</Text>
            {trackingFields[trackingType].map((kind, column) => (
              <Text key={kind} style={[styles.setHeaderText, { width: widths[column] }, styles.inputHeader]}>{trackingFieldLabel(trackingType, kind, preferences.units, shortDistance)}</Text>
            ))}
            {showCompletion ? <View style={styles.checkColumn} /> : null}
          </View> : null}</View>
          {exercise.sets.map((set, index) => (
            <HistorySetRow
              key={set.id}
              set={set}
              index={index}
              isLast={index === exercise.sets.length - 1}
              trackingType={trackingType}
              shortDistance={shortDistance}
              showPrevious
              showCompletion={showCompletion}
              onOpenDetails={() => setOpenSetIndex(index)}
              layout={{ stacked, widths }}
            />
          ))}
        </View>
      )}
      {openSet && (
        <SetDetailsCard
          visible
          set={openSet}
          index={openSetIndex ?? 0}
          editable={false}
          onChange={() => undefined}
          onDelete={() => undefined}
          onDone={() => setOpenSetIndex(null)}
          trackingType={trackingType}
          shortDistance={shortDistance}
        />
      )}
      {showOptions && optionsOpen ? <ExerciseOptionsSheet
        visible={optionsVisible}
        enterInstant={optionsRestoreInstant}
        readOnly
        exercise={exercise}
        completedWorkouts={completedWorkouts}
        excludeWorkoutId={workoutId}
        onClose={() => {
          // Slide out but stay mounted (renders nothing while closed) so a
          // previous-sessions push can restore it in place without timing an unmount.
          setOptionsVisible(false);
        }}
        onOpenPreviousSessions={() => undefined}
        onOpenExerciseInfo={() => undefined}
        onOpenWorkout={(sessionWorkoutId) => {
          setOptionsVisible(false);
          setRestorePreviousSessions(true);
          setPreviousSessionPushStarted(true);
          navigation.push('WorkoutDetails', { workoutId: sessionWorkoutId, returnTo: 'History', returnContext: 'previous-sessions', backAccessibilityLabel: t('live.backToWorkout') });
        }}
      /> : null}
    </View>
  );
}

/** A small "Uni" chip marking a unilateral exercise, whose sets complete a side at a time. */

function OffSessionBadge() {
  const theme = useForgeTheme();
  const t = useT();
  return (
    <View accessible accessibilityLabel={t('live.offSessionLabel')}>
      {/* A crossed-out notes glyph mirrors the "Mark off-session" action icon. */}
      <Icon name="notes-off" size={17} color={theme.slate} />
    </View>
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) => {
  const dashboardTheme = theme;
  return StyleSheet.create({
    exerciseSwipe: {
      position: 'relative',
      overflow: 'hidden',
      borderRadius: 16,
      backgroundColor: dashboardTheme.destructiveSurface,
    },
    // The exercise card owns its rounded surface. A transparent motion layer
    // preserves that curve while the destructive action is revealed behind it.
    exerciseSwipeContent: { zIndex: 1, flex: 1, alignSelf: 'stretch' },
    deleteExerciseActionLayer: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      width: 64,
      // Transparent so the container's red (which tints on press) reads as one
      // uniform surface across the whole reveal, corners included.
      backgroundColor: 'transparent',
    },
    deleteExerciseAction: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    deleteExerciseText: { color: dashboardTheme.textDestructive, ...typeScale.caption },
    exerciseCard: {
      backgroundColor: dashboardTheme.surface,
      borderRadius: scaleUI(16),
      overflow: 'hidden',
      paddingTop: scaleUI(4),
      paddingHorizontal: scaleUI(12),
      paddingBottom: 0,
      shadowColor: dashboardTheme.shadow,
      shadowOpacity: dashboardTheme.cardShadowOpacity ?? 0.06,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    exerciseCardLarge: { paddingTop: scaleUI(8), paddingHorizontal: scaleUI(16) },
    collapsibleExerciseCard: {
      overflow: 'hidden',
      borderRadius: scaleUI(16),
      paddingTop: 0,
      paddingHorizontal: 0,
    },
  readOnlyExerciseCard: {
      overflow: 'hidden',
      borderRadius: scaleUI(16),
      backgroundColor: dashboardTheme.surface,
      shadowColor: dashboardTheme.shadow,
      shadowOpacity: dashboardTheme.cardShadowOpacity ?? 0.06,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
  },
  readOnlyExerciseHeaderRow: { flexDirection: 'row', alignItems: 'center' },
  readOnlyExerciseHeaderPressable: { flex: 1, borderRadius: scaleUI(16), overflow: 'hidden' },
  readOnlyMoreButton: { width: 44, height: 44, borderRadius: 22, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginRight: 6 },
    readOnlyExerciseHeader: {
      minHeight: scaleUI(56),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingHorizontal: scaleUI(12),
      paddingVertical: scaleUI(8),
    },
    readOnlyExerciseCopy: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
      gap: 2,
    },
    readOnlyExerciseTitleRow: {
      flexDirection: 'row',
      // Centred, not baseline: a wrapped two-line name keeps the set count level with
      // the row's chevron and More button instead of pinning it to the first line.
      alignItems: 'center',
      gap: 4,
    },
    readOnlyExerciseNameRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
    readOnlyExerciseName: {
      flexShrink: 1,
      color: dashboardTheme.ink,
      ...typeScale.cardTitle,
    },
    readOnlyExerciseCount: {
      flexShrink: 0,
      marginLeft: 4,
      color: dashboardTheme.slate,
      ...typeScale.label,
    },
    readOnlySets: { paddingHorizontal: scaleUI(12), paddingBottom: 0 },
    exerciseHeader: {
      minHeight: scaleUI(30),
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    exerciseHeaderLarge: { minHeight: scaleUI(42) },
    exerciseHeaderWithMetadata: { minHeight: scaleUI(48), paddingVertical: scaleUI(4) },
    // Vertical padding keeps a wrapped (two-line) name off the card edges; a
    // single-line row still resolves to the 64 minimum.
    // Same compact height as the read-only exercise rows; the row still grows with
    // wrapped names or larger text.
    collapsibleExerciseHeader: {
      minHeight: scaleUI(56),
      paddingHorizontal: scaleUI(12),
      paddingVertical: scaleUI(8),
    },
    collapsibleExerciseCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: scaleUI(2) },
    // `flex: 0` resolves to `flex-basis: 0` on react-native-web, collapsing the
    // name to zero width; keep it shrinkable but content-sized instead.
    collapsibleExerciseName: { flexShrink: 1 },
    collapsibleExerciseMeta: { marginTop: 0, ...typeScale.supporting, color: dashboardTheme.slate },
    collapsibleChevron: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
    pointerEventsNone: { pointerEvents: 'none' },
    collapsibleExerciseBody: {
      paddingHorizontal: scaleUI(12),
      paddingTop: scaleUI(3),
      borderTopWidth: 1,
      borderTopColor: dashboardTheme.border,
    },
    exerciseName: {
      flexShrink: 1,
      color: dashboardTheme.ink,
      ...typeScale.cardTitle,
    },
    exerciseCopy: { flex: 1, minWidth: 0, justifyContent: 'center' },
    exerciseNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
    exerciseMetadata: { marginTop: 1, color: dashboardTheme.slate, ...typeScale.supporting },
    exerciseNoteRow: { marginTop: 3, flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
    exerciseNote: { flex: 1, color: dashboardTheme.slate, ...typeScale.supporting },
    exerciseNameLarge: typeScale.sectionTitle,
    moreButton: {
      borderRadius: 22,
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -6,
    },
    setHeader: {
      minHeight: scaleUI(30),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleUI(6),
      borderBottomWidth: 1,
      borderBottomColor: dashboardTheme.divider,
    },
    setHeaderLarge: { minHeight: scaleUI(34) },
    setHeaderText: { color: dashboardTheme.slate, ...typeScale.label, textAlign: 'center' },
    // setColumn/checkColumn hold the 46x44 / 44x44 tap targets, so they stay fixed.
    setColumn: { width: 46 },
    previousColumn: { flex: 1 },
    firstInputWithoutPrevious: { marginLeft: 'auto' },
    inputHeader: { textAlign: 'center' },
    checkColumn: { width: 44 },
    addSet: {
      minHeight: 44,
      borderTopWidth: 1,
      borderTopColor: dashboardTheme.divider,
    },
    addSetLarge: { minHeight: 48 },
    readOnlySetRow: {
      minHeight: scaleUI(48),
      borderBottomWidth: 1,
      borderBottomColor: dashboardTheme.divider,
    },
    readOnlyMinimalSetRow: { minHeight: 44, borderBottomWidth: 0 },
    readOnlySetValues: { minHeight: scaleUI(48), flexDirection: 'row', alignItems: 'center', gap: scaleUI(6) },
    setNumberWrap: { position: 'relative', width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
    historySetNumberChip: { position: 'relative', width: scaleUI(30), height: scaleUI(30) },
    setNumber: {
      width: scaleUI(30),
      height: scaleUI(30),
      borderRadius: scaleUI(15),
      textAlign: 'center',
      backgroundColor: dashboardTheme.surfaceMuted,
      color: dashboardTheme.ink,
      ...typeScale.caption,
      lineHeight: scaleUI(30),
    },
    historySetCommentIndicator: {
      position: 'absolute',
      right: 1,
      bottom: 1,
      width: scaleUI(7),
      height: scaleUI(7),
      borderRadius: scaleUI(3.5),
      backgroundColor: dashboardTheme.ink,
    },
    historySetTargetIndicator: {
      position: 'absolute',
      top: 1,
      left: 1,
      width: scaleUI(7),
      height: scaleUI(7),
      borderRadius: scaleUI(3.5),
      backgroundColor: dashboardTheme.setTargetIndicator,
    },
    historySetRpeIndicator: {
      position: 'absolute',
      bottom: 1,
      left: 3,
      color: dashboardTheme.ink,
      ...typeScale.caption,
    },
    previous: {
      flex: 1,
      color: dashboardTheme.ink,
      ...typeScale.body,
      textAlign: 'center',
    },
    readOnlyInput: {
      minHeight: scaleUI(36),
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: dashboardTheme.divider,
      borderRadius: scaleUI(8),
      backgroundColor: dashboardTheme.surfaceMuted,
    },
    readOnlyInputText: { color: dashboardTheme.ink, ...typeScale.body },
    check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  });
};
