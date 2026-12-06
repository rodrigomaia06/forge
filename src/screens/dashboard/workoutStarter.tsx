import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { ForgeSheetScrollView } from '../../components/ui/ForgeSheetScrollView';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Animated, { FadeIn } from 'react-native-reanimated';

import {
  Button,
  ForgeBackButton,
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgeCard,
  ForgeSheetHeader,
  ForgeText as Text,
  Icon,
  lightHaptic,
  pressedFeedback,
  pressedFeedbackSubtle,
  selectionHaptic,
  useAfterSheetClose,
} from '../../components/ui';
import { useSettings } from '../../state/SettingsContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { usePlans } from '../../state/PlansContext';
import { routineExercisesWithNextSessionTargets } from '../../domain/workouts/nextSessionTargets';
import { getWorkoutTypePresentation } from '../../domain/workouts/presentation';
import type { WorkoutSuggestion } from '../../domain/workouts/suggestNextWorkout';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import { scaleUI } from '../../theme/scale';
import { spacing, typeScale } from '../../theme/tokens';
import { workoutTypeIcon } from '../settings/workoutTypeIcon';
import { useStartWorkoutGuard } from '../useStartWorkoutGuard';
import type { ReactNode } from 'react';
import type { ForgeTheme, RootNavigationProp, WorkoutPlan, WorkoutRoutine } from '../../types';

export interface WorkoutStarter {
  /** Opens the blank / routine chooser sheet. */
  openChooser: () => void;
  /** Starts a specific routine immediately, bypassing the chooser. */
  startRoutine: (routine: WorkoutRoutine, plan?: WorkoutPlan) => void;
  /** The chooser sheet element. Render it once inside the screen tree. */
  sheet: ReactNode;
}

/**
 * Owns the "start a workout" flow shared by the dashboard header action and the
 * suggested-workout hero: the blank/routine chooser sheet, and starting either a
 * blank session or a routine (seeded with next-session targets).
 */
export function useWorkoutStarter(suggestion: WorkoutSuggestion | null): WorkoutStarter {
  const navigation = useNavigation<RootNavigationProp>();
  const { startWorkout, completedWorkouts } = useWorkouts();
  const { plans, standaloneRoutines } = usePlans();
  const { guardStart, notice } = useStartWorkoutGuard();
  const { runAfterClose, onClosed } = useAfterSheetClose();
  const [workoutSourceOpen, setWorkoutSourceOpen] = React.useState(false);
  const [selectedPlanId, setSelectedPlanId] = React.useState<string | null>(null);
  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId);

  const openChooser = React.useCallback(() => {
    lightHaptic();
    setWorkoutSourceOpen(true);
  }, []);

  const startBlankWorkout = React.useCallback(() => {
    // Run guardStart (which may present the "workout in progress" dialog) only
    // once the source sheet has fully closed; iOS drops a Modal shown while
    // another is dismissing.
    runAfterClose(() =>
      guardStart(() => {
        startWorkout();
        // Land on the empty workout and let the user open the picker explicitly via
        // "Add exercise" — starting a blank session should not force the picker open.
        navigation.navigate('ActiveWorkout');
      }),
    );
    setWorkoutSourceOpen(false);
  }, [guardStart, navigation, runAfterClose, startWorkout]);

  const startRoutineImmediate = React.useCallback(
    (routine: WorkoutRoutine, plan?: WorkoutPlan) => {
      guardStart(() => {
        startWorkout({
          name: plan ? `${plan.name} - ${routine.name}` : routine.name,
          type: routine.type,
          note: routine.note,
          attributes: routine.attributes
            ? Object.fromEntries(Object.keys(routine.attributes).map((label) => [label, '']))
            : undefined,
          attributeIcons: routine.attributeIcons,
          routineId: routine.id,
          routineTemplate: routine,
          planId: plan?.id ?? routine.planId,
          exercises: routineExercisesWithNextSessionTargets(routine, completedWorkouts),
        });
        navigation.navigate('ActiveWorkout');
      });
    },
    [completedWorkouts, guardStart, navigation, startWorkout],
  );

  // Direct entry (e.g. the suggested-workout hero) has no chooser sheet to wait on.
  const startRoutine = React.useCallback(
    (routine: WorkoutRoutine, plan?: WorkoutPlan) => {
      selectionHaptic();
      startRoutineImmediate(routine, plan);
    },
    [startRoutineImmediate],
  );

  // Chosen from the chooser sheet: defer until it has fully closed.
  const startRoutineFromChooser = React.useCallback(
    (routine: WorkoutRoutine, plan?: WorkoutPlan) => {
      selectionHaptic();
      runAfterClose(() => startRoutineImmediate(routine, plan));
      setSelectedPlanId(null);
      setWorkoutSourceOpen(false);
    },
    [runAfterClose, startRoutineImmediate],
  );

  const sheet = (
    <>
      <ForgeBottomSheet
        visible={workoutSourceOpen}
        onClose={() => {
          setWorkoutSourceOpen(false);
          setSelectedPlanId(null);
        }}
        onBackRequest={() => {
          if (!selectedPlan) return false;
          setSelectedPlanId(null);
          return true;
        }}
        onClosed={onClosed}
        accessibilityLabel="Dismiss workout source chooser"
        surfaceTestID="dashboard-workout-source-chooser"
        waitForContentLayoutBeforeEnter
      >
        {(closeSheet) => (
          <RoutineSourceContent
            suggestion={suggestion}
            selectedPlan={selectedPlan}
            plans={plans}
            standaloneRoutines={standaloneRoutines}
            closeSheet={closeSheet}
            onBack={() => setSelectedPlanId(null)}
            onChoosePlan={setSelectedPlanId}
            onStartBlank={startBlankWorkout}
            onSelectRoutine={startRoutineFromChooser}
          />
        )}
      </ForgeBottomSheet>
      {notice}
    </>
  );

  return { openChooser, startRoutine, sheet };
}

function RoutineSourceContent({
  suggestion,
  selectedPlan,
  plans,
  standaloneRoutines,
  closeSheet,
  onBack,
  onChoosePlan,
  onStartBlank,
  onSelectRoutine,
}: {
  suggestion: WorkoutSuggestion | null;
  selectedPlan?: WorkoutPlan;
  plans: WorkoutPlan[];
  standaloneRoutines: WorkoutRoutine[];
  closeSheet: () => void;
  onBack: () => void;
  onChoosePlan: (planId: string) => void;
  onStartBlank: () => void;
  onSelectRoutine: (routine: WorkoutRoutine, plan?: WorkoutPlan) => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  const reducedMotion = useForgeReducedMotion();
  const [hasOpenedPlan, setHasOpenedPlan] = React.useState(false);
  const [routinesExpanded, setRoutinesExpanded] = React.useState(false);
  const [plansExpanded, setPlansExpanded] = React.useState(false);
  const availablePlans = plans.filter((plan) => plan.routines.length > 0);
  return (
    <>
      <ForgeBottomSheetHandle />
      <ForgeSheetHeader
        title={selectedPlan?.name ?? 'Start workout'}
        onClose={closeSheet}
        closeAccessibilityLabel="Close workout chooser"
        leading={
          selectedPlan ? (
            <ForgeBackButton accessibilityLabel="Back to workout sources" onPress={onBack} />
          ) : undefined
        }
      />
      <ForgeSheetScrollView
        key={selectedPlan ? `plan:${selectedPlan.id}` : 'sources'}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          entering={
            hasOpenedPlan && !reducedMotion ? FadeIn.duration(forgeMotion.state) : undefined
          }
          style={styles.content}
        >
          {selectedPlan ? (
            selectedPlan.routines.length ? (
              <ForgeCard variant="nested" size="compact">
                <RoutineChoiceRows
                  routines={selectedPlan.routines}
                  onPress={(routine) => onSelectRoutine(routine, selectedPlan)}
                />
              </ForgeCard>
            ) : (
              <Text style={styles.empty}>This plan has no routines yet.</Text>
            )
          ) : (
            <>
              {suggestion ? (
                <WorkoutStartChoices
                  suggestion={suggestion}
                  onStart={() => onSelectRoutine(suggestion.routine, suggestion.plan)}
                  onStartBlank={onStartBlank}
                />
              ) : (
                <Button
                  label="Blank workout"
                  icon="play"
                  onPress={onStartBlank}
                  style={styles.blank}
                />
              )}
              <RoutineSourceGroup
                title="Standalone routines"
                count={standaloneRoutines.length}
                plural="routines"
                expanded={routinesExpanded}
                onToggle={() => setRoutinesExpanded((expanded) => !expanded)}
              >
                <RoutineChoiceRows
                  routines={standaloneRoutines}
                  onPress={(routine) => onSelectRoutine(routine)}
                />
              </RoutineSourceGroup>
              <RoutineSourceGroup
                title="Plans"
                count={availablePlans.length}
                plural="plans"
                expanded={plansExpanded}
                onToggle={() => setPlansExpanded((expanded) => !expanded)}
              >
                {availablePlans.map((plan, index) => (
                  <Pressable
                    key={plan.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Choose routine from ${plan.name}`}
                    onPress={() => {
                      lightHaptic();
                      setHasOpenedPlan(true);
                      onChoosePlan(plan.id);
                    }}
                    style={({ pressed }) => [
                      styles.row,
                      index > 0 && styles.divider,
                      pressed && pressedFeedbackSubtle,
                    ]}
                  >
                    <Icon name="layers" size={21} color={theme.ink} />
                    <View style={styles.rowText}>
                      <Text style={styles.rowLabel}>{plan.name}</Text>
                      <Text style={styles.rowDetail}>
                        {plan.routines.length === 1
                          ? '1 routine'
                          : `${plan.routines.length} routines`}
                      </Text>
                    </View>
                    <Icon name="chevron-forward" size={20} color={theme.slate} />
                  </Pressable>
                ))}
              </RoutineSourceGroup>
            </>
          )}
        </Animated.View>
      </ForgeSheetScrollView>
    </>
  );
}

function WorkoutStartChoices({
  suggestion,
  onStart,
  onStartBlank,
}: {
  suggestion: WorkoutSuggestion;
  onStart: () => void;
  onStartBlank: () => void;
}) {
  const { routine } = suggestion;
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  const { preferences } = useSettings();
  const { background } = getWorkoutTypePresentation(
    routine.type,
    preferences.workoutTypes,
    theme,
    0.18,
  );
  return (
    <View style={styles.startChoices}>
      <ForgeCard
        variant="nested"
        size="compact"
        style={[styles.suggestedChoice, { backgroundColor: background }]}
      >
        <View style={styles.suggestedHeading}>
          <Text style={styles.suggestedTitle}>{routine.name}</Text>
          <Text style={[styles.groupCount, styles.suggestedMetadata]}>Up next · {routine.type}</Text>
        </View>
        <Button
          label="Start"
          icon="play"
          haptic="none"
          accessibilityLabel={`Start suggested workout: ${routine.name}`}
          onPress={onStart}
          style={styles.startButton}
        />
      </ForgeCard>
      <ForgeCard variant="nested" size="compact">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Blank workout"
          onPress={() => {
            lightHaptic();
            onStartBlank();
          }}
          style={({ pressed }) => [styles.row, pressed && pressedFeedback]}
        >
          <View style={styles.rowText}>
            <Text style={styles.choiceTitle}>Blank workout</Text>
            <Text style={styles.label}>Choose exercises</Text>
          </View>
          <Icon name="chevron-forward" size={scaleUI(18)} color={theme.slate} />
        </Pressable>
      </ForgeCard>
    </View>
  );
}

function RoutineSourceGroup({
  title,
  count,
  plural,
  expanded,
  onToggle,
  children,
}: {
  title: string;
  count: number;
  plural: 'routines' | 'plans';
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  if (!count) return null;

  const collapsible = count > 2;
  const countLabel = `${count} ${plural}`;
  return (
    <View style={styles.group}>
      {!collapsible ? (
        <Text accessibilityRole="header" style={styles.label}>
          {title}
        </Text>
      ) : null}
      <ForgeCard variant="nested" size="compact">
        {collapsible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title}, ${countLabel}`}
            accessibilityState={{ expanded }}
            aria-expanded={expanded}
            onPress={() => {
              lightHaptic();
              onToggle();
            }}
            style={({ pressed }) => [styles.row, styles.groupToggle, pressed && pressedFeedback]}
          >
            <Icon
              name={plural === 'plans' ? 'layers' : 'task-list'}
              size={scaleUI(20)}
              color={theme.ink}
            />
            <Text style={[styles.rowText, styles.choiceTitle]}>{title}</Text>
            <Text style={styles.groupCount}>{countLabel}</Text>
            <View style={expanded && styles.expandedChevron}>
              <Icon name="chevron-forward" size={scaleUI(18)} color={theme.slate} />
            </View>
          </Pressable>
        ) : null}
        {!collapsible || expanded ? (
          <View style={collapsible && styles.divider}>{children}</View>
        ) : null}
      </ForgeCard>
    </View>
  );
}

function RoutineChoiceRows({
  routines,
  onPress,
}: {
  routines: WorkoutRoutine[];
  onPress: (routine: WorkoutRoutine) => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  const { preferences } = useSettings();
  return (
    <>
      {routines.map((routine, index) => {
        const type = preferences.workoutTypes.find((item) => item.name === routine.type) ?? {
          id: 'retained-routine-type',
          name: routine.type,
          color: theme.ink,
          source: 'custom' as const,
          hidden: true,
        };
        return (
          <Pressable
            key={routine.id}
            accessibilityRole="button"
            accessibilityLabel={`Use ${routine.name} routine`}
            onPress={() => onPress(routine)}
            style={({ pressed }) => [
              styles.row,
              index > 0 && styles.divider,
              pressed && pressedFeedback,
            ]}
          >
            <Icon name={workoutTypeIcon(type)} size={21} color={theme.ink} />
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>{routine.name}</Text>
              <Text style={styles.rowDetail}>{routine.type}</Text>
            </View>
            <Icon name="play" size={20} color={theme.slate} />
          </Pressable>
        );
      })}
    </>
  );
}

const createRoutineSourceStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    content: {
      paddingTop: scaleUI(8),
      paddingBottom: scaleUI(24),
      paddingHorizontal: spacing.screen,
      gap: scaleUI(10),
    },
    blank: { minHeight: scaleUI(52) },
    startChoices: { gap: scaleUI(10) },
    suggestedChoice: { padding: scaleUI(12), gap: scaleUI(4) },
    suggestedHeading: { flexDirection: 'row', alignItems: 'baseline', gap: scaleUI(8) },
    suggestedTitle: { ...typeScale.sectionTitle, color: theme.ink, flex: 1 },
    suggestedMetadata: { maxWidth: '55%' },
    choiceTitle: { ...typeScale.controlLabel, color: theme.ink },
    startButton: { marginTop: scaleUI(4) },
    groupToggle: {
      minHeight: Math.max(44, scaleUI(46)),
      gap: scaleUI(8),
      paddingVertical: scaleUI(6),
    },
    groupCount: { ...typeScale.label, color: theme.slate, flexShrink: 1, textAlign: 'right' },
    expandedChevron: { transform: [{ rotate: '90deg' }] },
    group: { gap: 8 },
    label: { color: theme.slate, ...typeScale.label },
    row: {
      minHeight: 60,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
    rowText: { flex: 1, gap: 2 },
    rowLabel: { color: theme.ink, ...typeScale.label },
    rowDetail: { color: theme.slate, ...typeScale.caption },
    empty: { paddingHorizontal: 4, color: theme.slate, ...typeScale.supporting },
  });
