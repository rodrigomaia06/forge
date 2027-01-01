import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { ForgeSheetScrollView } from '../../components/ui/ForgeSheetScrollView';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import {
  Button,
  ForgeBackButton,
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgeCard,
  ForgeEntityName,
  ForgeSheetHeader,
  ForgeText as Text,
  Icon,
  lightHaptic,
  pressedFeedback,
  selectionHaptic,
  useAfterSheetClose,
} from '../../components/ui';
import { resolveForgeControlFill, useForgeControlSurface } from '../../components/ui/ForgeControlSurface';
import { useForgeTitleWidths } from '../../components/ui/ForgeHeaderTitle';
import { taxonomyText } from '../../i18n/taxonomy';
import { useT } from '../../state/LanguageContext';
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
import { useStartWorkoutGuard } from '../useStartWorkoutGuard';
import type { ReactNode } from 'react';
import type { ForgeTheme, WorkoutPlan, WorkoutRoutine } from '../../types';

type RoutineMenu = 'routines' | 'plans';

/** Few enough to open in the suggestion's place; more get a section of the sheet to themselves. */
function fitsBeside(menu: RoutineMenu, plans: WorkoutPlan[], standaloneRoutines: WorkoutRoutine[]): boolean {
  if (menu === 'routines') return standaloneRoutines.length <= 4;
  const filled = plans.filter((plan) => plan.routines.length);
  return filled.length <= 2 && filled.reduce((sum, plan) => sum + plan.routines.length, 0) <= 5;
}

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
  const { completedWorkouts } = useWorkouts();
  const { plans, standaloneRoutines } = usePlans();
  const { guardStart, notice } = useStartWorkoutGuard();
  const t = useT();
  const { runAfterClose, onClosed } = useAfterSheetClose();
  const [workoutSourceOpen, setWorkoutSourceOpen] = React.useState(false);
  const [menu, setMenu] = React.useState<RoutineMenu | null>(null);
  const section = menu && !fitsBeside(menu, plans, standaloneRoutines) ? menu : null;

  const openChooser = React.useCallback(() => {
    lightHaptic();
    // Reset on the way in, so the closing sheet keeps what it shows.
    setMenu(null);
    setWorkoutSourceOpen(true);
  }, []);

  const startBlankWorkout = React.useCallback(() => {
    // Run guardStart (which may present the "workout in progress" dialog) only
    // once the source sheet has fully closed; iOS drops a Modal shown while
    // another is dismissing.
    runAfterClose(() => guardStart());
    setWorkoutSourceOpen(false);
  }, [guardStart, runAfterClose]);

  const startRoutineImmediate = React.useCallback(
    (routine: WorkoutRoutine, plan?: WorkoutPlan) => {
      guardStart({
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
    },
    [completedWorkouts, guardStart],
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
      setWorkoutSourceOpen(false);
    },
    [runAfterClose, startRoutineImmediate],
  );

  const sheet = (
    <>
      <ForgeBottomSheet
        visible={workoutSourceOpen}
        onClose={() => setWorkoutSourceOpen(false)}
        onBackRequest={() => {
          if (!section) return false;
          setMenu(null);
          return true;
        }}
        onClosed={onClosed}
        accessibilityLabel={t('dashboard.closeSource')}
        surfaceTestID="dashboard-workout-source-chooser"
        waitForContentLayoutBeforeEnter
      >
        {(closeSheet) => (
          <RoutineSourceContent
            suggestion={suggestion}
            plans={plans}
            standaloneRoutines={standaloneRoutines}
            menu={menu}
            section={section}
            onMenu={setMenu}
            closeSheet={closeSheet}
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
  plans,
  standaloneRoutines,
  menu,
  section,
  onMenu,
  closeSheet,
  onStartBlank,
  onSelectRoutine,
}: {
  suggestion: WorkoutSuggestion | null;
  plans: WorkoutPlan[];
  standaloneRoutines: WorkoutRoutine[];
  menu: RoutineMenu | null;
  /** The open menu that has the sheet to itself. */
  section: RoutineMenu | null;
  onMenu: (menu: RoutineMenu | null) => void;
  closeSheet: () => void;
  onStartBlank: () => void;
  onSelectRoutine: (routine: WorkoutRoutine, plan?: WorkoutPlan) => void;
}) {
  const styles = useThemedStyles(createRoutineSourceStyles);
  const reducedMotion = useForgeReducedMotion();
  const t = useT();
  // The sheet's own entrance covers the first view; only later ones fade in.
  const [hasEntered, setHasEntered] = React.useState(false);
  const filledPlans = plans.filter((plan) => plan.routines.length > 0);
  const menus = (
    [
      { key: 'routines', count: standaloneRoutines.length },
      { key: 'plans', count: filledPlans.length },
    ] as const
  ).filter((item) => item.count > 0);

  const menuContent = (key: RoutineMenu) =>
    key === 'routines' ? (
      <RoutinePills routines={standaloneRoutines} onPress={(routine) => onSelectRoutine(routine)} />
    ) : (
      filledPlans.map((plan) => (
        <View key={plan.id} style={styles.planGroup}>
          <ForgeEntityName accessibilityRole="header" style={styles.planLabel}>
            {plan.name}
          </ForgeEntityName>
          <RoutinePills routines={plan.routines} onPress={(routine) => onSelectRoutine(routine, plan)} />
        </View>
      ))
    );

  const menuTiles = menus.map(({ key, count }) => {
    const beside = fitsBeside(key, plans, standaloneRoutines);
    return (
      <MenuTile
        key={key}
        menu={key}
        count={count}
        expanded={beside ? menu === key : undefined}
        onPress={() => {
          setHasEntered(!beside || hasEntered);
          onMenu(menu === key ? null : key);
        }}
      />
    );
  });
  const openPanel =
    menu && !section ? (
      <ForgeCard variant="nested" style={[styles.panel, suggestion && styles.mainTile]}>
        {menuContent(menu)}
      </ForgeCard>
    ) : null;

  return (
    <>
      <ForgeBottomSheetHandle />
      <ForgeSheetHeader
        title={section ? t(`common.${section}`) : t('dashboard.startWorkout')}
        onClose={closeSheet}
        closeAccessibilityLabel={t('dashboard.closeChooser')}
        leading={
          section ? (
            <ForgeBackButton accessibilityLabel={t('dashboard.backToSources')} onPress={() => onMenu(null)} />
          ) : undefined
        }
      />
      <ForgeSheetScrollView key={section ?? 'sources'} showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={hasEntered && !reducedMotion ? FadeIn.duration(forgeMotion.state) : undefined}
          style={styles.content}
        >
          {section === 'routines' ? (
            <ForgeCard variant="nested" style={styles.panel}>
              {menuContent(section)}
            </ForgeCard>
          ) : section === 'plans' ? (
            filledPlans.map((plan) => (
              <ForgeCard key={plan.id} variant="nested" style={styles.panel}>
                <ForgeEntityName accessibilityRole="header" style={styles.planTitle}>
                  {plan.name}
                </ForgeEntityName>
                <RoutinePills routines={plan.routines} onPress={(routine) => onSelectRoutine(routine, plan)} />
              </ForgeCard>
            ))
          ) : (
            <>
              {suggestion ? (
                <View style={styles.tileRow}>
                  {openPanel ?? (
                    <SuggestedTile
                      suggestion={suggestion}
                      onStart={() => onSelectRoutine(suggestion.routine, suggestion.plan)}
                    />
                  )}
                  {menus.length ? <View style={styles.menuColumn}>{menuTiles}</View> : null}
                </View>
              ) : menus.length ? (
                <>
                  <View style={styles.tileRow}>{menuTiles}</View>
                  {openPanel}
                </>
              ) : null}
              <Button
                label={t('dashboard.blank')}
                icon={suggestion ? 'add' : 'play'}
                variant={suggestion ? 'secondary' : 'primary'}
                onPress={onStartBlank}
                style={styles.blank}
              />
            </>
          )}
        </Animated.View>
      </ForgeSheetScrollView>
    </>
  );
}

function SuggestedTile({ suggestion, onStart }: { suggestion: WorkoutSuggestion; onStart: () => void }) {
  const { routine } = suggestion;
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  const { preferences } = useSettings();
  const t = useT();
  const type = getWorkoutTypePresentation(routine.type, preferences.workoutTypes, theme, 0.18);
  // The name steps down until its longest word fits, and only then breaks.
  const { word, probe } = useForgeTitleWidths(routine.name, styles.suggestedName);
  const [room, setRoom] = React.useState(0);
  const { fontSize, lineHeight } = typeScale.display;
  const fit = room && word > room ? Math.max(0.6, (room - 1) / word) : 1;
  return (
    <ForgeCard variant="nested" style={[styles.suggested, styles.mainTile]}>
      <View style={[styles.typeCircle, { backgroundColor: type.background }]}>
        <Icon name={type.icon} size={scaleUI(24)} color={type.color} />
      </View>
      <View style={styles.suggestedBody} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
        {probe}
        <View>
          <Text style={styles.detail}>{t('dashboard.suggested')}</Text>
          <ForgeEntityName style={[styles.suggestedName, { fontSize: fontSize * fit, lineHeight: lineHeight * fit }]}>
            {routine.name}
          </ForgeEntityName>
        </View>
        <Button
          label={t('dashboard.start')}
          icon="play"
          haptic="none"
          accessibilityLabel={t('dashboard.startSuggested', { name: routine.name })}
          onPress={onStart}
        />
      </View>
    </ForgeCard>
  );
}

/** Opens a menu: beside (`expanded` says whether it is open) or, without it, as a section. */
function MenuTile({
  menu,
  count,
  expanded,
  onPress,
}: {
  menu: RoutineMenu;
  count: number;
  expanded?: boolean;
  onPress: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  const t = useT();
  const title = t(`common.${menu}`);
  const detail = t(menu === 'plans' ? 'dashboard.savedPlans' : 'dashboard.savedRoutines', { count });
  return (
    <ForgeCard
      variant="nested"
      style={[styles.menuTile, expanded && { backgroundColor: theme.surfaceInset }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${detail}`}
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        onPress={() => {
          lightHaptic();
          onPress();
        }}
        style={({ pressed }) => [styles.menuPressable, pressed && pressedFeedback]}
      >
        <View style={styles.menuIcons}>
          <Icon name={menu === 'plans' ? 'layers' : 'task-list'} size={scaleUI(24)} color={theme.ink} />
          <View style={expanded === undefined ? undefined : expanded ? styles.chevronUp : styles.chevronDown}>
            <Icon name="chevron-forward" size={scaleUI(18)} color={theme.slate} />
          </View>
        </View>
        <View>
          <Text style={styles.menuTitle}>{title}</Text>
          <Text style={styles.detail}>{detail}</Text>
        </View>
      </Pressable>
    </ForgeCard>
  );
}

/** Routines as pills that wrap, each marked with its type; a tap starts one. */
function RoutinePills({
  routines,
  onPress,
}: {
  routines: WorkoutRoutine[];
  onPress: (routine: WorkoutRoutine) => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createRoutineSourceStyles);
  const { preferences } = useSettings();
  const t = useT();
  const fill = resolveForgeControlFill(theme, useForgeControlSurface());
  return (
    <View style={styles.pills}>
      {routines.map((routine) => {
        const type = getWorkoutTypePresentation(routine.type, preferences.workoutTypes, theme, 1);
        return (
          <Pressable
            key={routine.id}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard.useRoutine', {
              name: routine.name,
              type: taxonomyText(t, 'workoutTypes', routine.type),
            })}
            onPress={() => onPress(routine)}
            style={({ pressed }) => [styles.pill, { backgroundColor: fill }, pressed && pressedFeedback]}
          >
            {/* Boxed so a wrapping name cannot squeeze the icon. */}
            <View>
              <Icon name={type.icon} size={scaleUI(18)} color={type.color} />
            </View>
            <ForgeEntityName style={styles.pillName}>{routine.name}</ForgeEntityName>
          </Pressable>
        );
      })}
    </View>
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
    tileRow: { flexDirection: 'row', gap: scaleUI(10) },
    /** The suggestion, or the menu opened in its place, beside the column of menu tiles. */
    mainTile: { flex: 1.35, minHeight: scaleUI(234) },
    menuColumn: { flex: 1, gap: scaleUI(10) },
    suggested: { padding: scaleUI(16), gap: scaleUI(12), justifyContent: 'space-between' },
    typeCircle: {
      width: scaleUI(48),
      height: scaleUI(48),
      borderRadius: scaleUI(24),
      alignItems: 'center',
      justifyContent: 'center',
    },
    suggestedBody: { gap: scaleUI(12) },
    suggestedName: { ...typeScale.display, color: theme.ink },
    detail: { ...typeScale.supporting, color: theme.slate },
    menuTile: { flex: 1, minHeight: scaleUI(112) },
    menuPressable: { flexGrow: 1, padding: scaleUI(14), gap: scaleUI(10), justifyContent: 'space-between' },
    menuIcons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    chevronDown: { transform: [{ rotate: '90deg' }] },
    chevronUp: { transform: [{ rotate: '-90deg' }] },
    menuTitle: { ...typeScale.controlLabel, color: theme.ink },
    panel: { padding: scaleUI(12), gap: scaleUI(12) },
    planGroup: { gap: scaleUI(8) },
    planLabel: { ...typeScale.supporting, color: theme.slate },
    planTitle: { ...typeScale.cardTitle, color: theme.ink },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: scaleUI(8) },
    pill: {
      maxWidth: '100%',
      minHeight: Math.max(44, scaleUI(44)),
      borderRadius: scaleUI(22),
      paddingLeft: scaleUI(14),
      paddingRight: scaleUI(16),
      paddingVertical: scaleUI(8),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleUI(8),
    },
    pillName: { ...typeScale.controlLabel, color: theme.ink },
    blank: { minHeight: scaleUI(52) },
  });
