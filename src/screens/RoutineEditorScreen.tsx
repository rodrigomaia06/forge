import { moveListItem, reorderAccessibility } from '../components/ui/forgeReorder';
import { useForgeDetailHeading } from '../components/ui';
import { scaleUI } from '../theme/scale';
import { centeredPressFeedback, ForgePressable as Pressable } from '../components/ui/ForgePressable';
import { retypeExercise } from '../domain/exercises/trackingChanges';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { FlatList as GestureHandlerFlatList } from 'react-native-gesture-handler';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { usePreventRemove } from '@react-navigation/native';
import DraggableFlatList, {
  ScaleDecorator,
  ShadowDecorator,
} from 'react-native-draggable-flatlist';

import {
  AppScreen,
  Button,
  errorHaptic,
  ForgeActionSheet,
  ForgeAttributeEditorSheet,
  ForgeAttributeRow,
  ForgeSwipeableAttributeRow,
  ForgeBottomSheet,
  ForgeConfirmationDialog,
  ForgeText as Text,
  ForgeTextInput as TextInput,
  ForgeWorkoutTypeSheet,
  HeaderAction,
  HeaderActionGroup,
  joinedHeaderAction,
  HeaderEdge,
  Icon,
  lightHaptic,
  MissingRecordScreen,
  selectionHaptic,
  successHaptic,
  useAfterSheetClose,
} from '../components/ui';
import type { ForgeAttributeDraft } from '../components/ui';
import { AddExerciseSheet } from './activeWorkout/WorkoutSheets';
import { ExerciseSection, ReadOnlyExerciseSection } from './activeWorkout/ExerciseSection';
import { useFocusedSetKeyboardLift } from './activeWorkout/useFocusedSetKeyboardLift';
import { useForgeTheme } from '../theme/ThemeProvider';
import { ForgeControlSurface } from '../components/ui/ForgeControlSurface';
import { useForgeReducedMotion } from '../theme/motion';
import { animateLayout } from './activeWorkout/activeWorkoutFeedback';
import { useThemedStyles } from '../theme/useThemedStyles';
import { typeScale } from '../theme/tokens';
import { useDraftExerciseUndo } from '../state/exerciseUndo';
import { usePlans } from '../state/PlansContext';
import { useWorkouts } from '../state/WorkoutContext';
import { exercisesWithAddedPrevious, routineExercisesWithNextSessionTargets } from '../domain/workouts/nextSessionTargets';
import { effectiveTracking } from '../domain/exercises/tracking';
import { useSettings } from '../state/SettingsContext';
import { useExerciseText, useT } from '../state/LanguageContext';
import { taxonomyText } from '../i18n/taxonomy';
import { copyRoutineExercises, makeWorkoutId } from '../state/workoutMutations';
import { createExerciseSnapshot } from '../domain/exercises/exerciseSnapshot';
import { useShareItem } from '../utils/useShareItem';
import type { ExerciseCatalogItem } from '../data/exerciseCatalog';
import type {
  RootStackParamList,
  WorkoutExercise,
  WorkoutRoutine,
  WorkoutSetChanges,
  WorkoutTypePreference,
} from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'RoutineEditor'>;
type AttributeSheetState = ForgeAttributeDraft | null;
type RoutineDraftChange = (update: (current: WorkoutRoutine) => WorkoutRoutine) => void;
type RoutineConfirmation = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
};

export function RoutineEditorScreen({ navigation, route }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const { findRoutine, createRoutine, updateRoutine, deleteRoutine, plans, moveRoutine } = usePlans();
  const { completedWorkouts } = useWorkouts();
  const { preferences } = useSettings();
  const t = useT();
  const exerciseText = useExerciseText();
  const reducedMotion = useForgeReducedMotion();
  const creating = route.params.mode === 'create';
  const viewing = route.params.mode === 'view';
  const source = route.params.mode === 'edit' || route.params.mode === 'view'
    ? findRoutine(route.params.routineId)
    : undefined;
  const [initialDraft] = useState<WorkoutRoutine | null>(() =>
    route.params.mode === 'create'
      ? createRoutineDraft(route.params.planId)
      : (source ? withExerciseIds(cloneRoutine(source)) : null),
  );
  const [draft, setDraft] = useState<WorkoutRoutine | null>(() =>
    initialDraft ? cloneRoutine(initialDraft) : null,
  );
  // In read-only Visualize, enrich each exercise with the previous session it
  // was last performed so the set table shows history like the live workout.
  const viewingExercises = useMemo(
    () => (viewing && draft ? routineExercisesWithNextSessionTargets(draft, completedWorkouts) : null),
    [viewing, draft, completedWorkouts],
  );
  // While editing, the set table's greyed "previous" is display-only: derive
  // it from history (never persisted) so a removed and re-added exercise shows
  // its last session again. Keyed on exercise identity, tracking and set count
  // so typing into set fields does not rescan history on every keystroke.
  const editingPreviousKey = !viewing && draft
    ? draft.exercises.map((exercise) => `${exercise.id}|${exercise.exerciseId ?? exercise.name}|${effectiveTracking(exercise)}|${exercise.sets?.length ?? 0}`).join('\n')
    : null;
  const editingPrevious = useMemo(
    () => (editingPreviousKey !== null && draft
      ? exercisesWithAddedPrevious(
        draft.exercises.map((exercise, index) => asWorkoutExercise(exercise, [], exercise.id ?? `routine-exercise-${index}`)),
        completedWorkouts,
      ).map((exercise) => exercise.sets.map(({ previous, previousMeasurements }) => ({ previous, previousMeasurements })))
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editingPreviousKey, completedWorkouts],
  );
  const offerDraftUndo = useDraftExerciseUndo((restore) => {
    setDraft((current) => current && { ...current, exercises: restore(current.exercises as WorkoutExercise[]) });
    setError(null);
  });
  const [typeSheetOpen, setTypeSheetOpen] = useState(false);
  const [addingExercises, setAddingExercises] = useState(false);
  const [replacingExerciseIndex, setReplacingExerciseIndex] = useState<number | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [choosingPlan, setChoosingPlan] = useState(false);
  const { share: shareItem } = useShareItem();
  const { runAfterClose, onClosed: onOptionsClosed } = useAfterSheetClose();
  const [attributeSheet, setAttributeSheet] = useState<AttributeSheetState>(null);
  const [error, setError] = useState<string | null>(null);
  const [canLeave, setCanLeave] = useState(false);
  // Guards a double tap: the save handlers are synchronous, so state alone would not stop a second create.
  const savingRef = React.useRef(false);
  const [revealedExerciseId, setRevealedExerciseId] = useState<string | null>(null);
  const [completedRoutineSetIds, setCompletedRoutineSetIds] = useState<string[]>([]);
  const [reorderingExercises, setReorderingExercises] = useState(false);
  const [headerElevated, setHeaderElevated] = useState(false);
  const [confirmation, setConfirmation] = useState<RoutineConfirmation | null>(null);
  const exerciseListRef = React.useRef<GestureHandlerFlatList<WorkoutRoutine['exercises'][number]>>(null);
  const { onSetInputFocus, onScrollOffsetChange } = useFocusedSetKeyboardLift(exerciseListRef);
  const handleRoutineScrollOffset = (offset: number) => {
    onScrollOffsetChange(offset);
    setHeaderElevated((current) => {
      const next = offset > 1;
      return current === next ? current : next;
    });
  };

  // A pure content comparison against the SAVED shape: reverting an edit, or a
  // no-op change (re-selecting the current type, typing then clearing the note so
  // it goes '' vs the original undefined), matches how it opened and never raises
  // the discard prompt.
  const dirty = React.useMemo(() => {
    const comparable = (routine: WorkoutRoutine | null): string | null =>
      routine
        ? JSON.stringify({
            name: routine.name.trim(),
            type: routine.type.trim(),
            planId: routine.planId,
            note: optional(routine.note),
            exercises: routine.exercises.map((exercise) => ({
              ...exercise,
              sets: (exercise.sets ?? []).map(normalizeRoutineSet),
            })),
            ...normalizeAttributes(routine.attributes, routine.attributeIcons),
          })
        : null;
    return Boolean(draft && initialDraft && comparable(draft) !== comparable(initialDraft));
  }, [draft, initialDraft]);
  const noteHeight = routineNoteHeight(draft?.note);
  const [saveChoice, setSaveChoice] = useState<{ onAfter: () => void } | null>(null);
  const leave = (action: () => void): void => {
    setCanLeave(true);
    setTimeout(action, 0);
  };
  const confirmDiscard = (onDiscard: () => void): void =>
    setConfirmation({
      title: t('plans.discardTitle'),
      message: t('plans.discardMessage'),
      confirmLabel: t('plans.discardChanges'),
      onConfirm: () => leave(onDiscard),
    });
  // Leaving a changed EXISTING routine offers Update / Save as new / Don't save in a
  // bottom action sheet (owner decision); a brand-new routine keeps the simple discard confirmation.
  const onLeaveAttempt = (onAfter: () => void): void => {
    if (creating) confirmDiscard(onAfter);
    else setSaveChoice({ onAfter });
  };
  usePreventRemove(dirty && !canLeave, ({ data }) => {
    onLeaveAttempt(() => navigation.dispatch(data.action));
  });

  const { headerTitle: recordHeaderTitle, contentTitle } = useForgeDetailHeading(creating ? t('plans.newRoutine') : viewing ? draft?.name.trim() || t('common.routine') : t('plans.editRoutine'), undefined, undefined, 0, creating || !viewing);
  if (!draft || !initialDraft || (!creating && !source)) {
    return (
      <MissingRecordScreen
        title={t('plans.routineNotFound')}
        backLabel={t('plans.backToPlans')}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs', { screen: 'Plans' }))}
      />
    );
  }

  const change = (update: (current: WorkoutRoutine) => WorkoutRoutine): void => {
    setDraft((current) => (current ? update(current) : current));
    setError(null);
  };
  const exerciseIds = draft.exercises.map((exercise) => exercise.id as string);
  const addExercises = (exercises: ExerciseCatalogItem[]): void => {
    lightHaptic();
    animateLayout(reducedMotion);
    change((current) => ({
      ...current,
      exercises: [
        ...current.exercises,
        ...exercises.map((exercise) => ({
          id: makeWorkoutId('routine-exercise'),
          exerciseId: exercise.id,
          name: exercise.name,
          trackingType: exercise.trackingType,
          exerciseSnapshot: createExerciseSnapshot(exercise),
          sets: Array.from({ length: 3 }, () => ({
            id: makeWorkoutId('routine-set'),
            weight: '',
            reps: '',
          })),
        })),
      ],
    }));
    setAddingExercises(false);
  };
  const replaceExercise = (exercises: ExerciseCatalogItem[]): void => {
    const replacement = exercises[0];
    if (!replacement || replacingExerciseIndex === null) return;
    change((current) => ({
      ...current,
      exercises: current.exercises.map((exercise, index) => index === replacingExerciseIndex ? {
        // Like the live workout: keep the slot (id, superset, set count) and start clean,
        // dropping the old tracking override, note, values and targets.
        id: exercise.id,
        supersetId: exercise.supersetId,
        exerciseId: replacement.id,
        name: replacement.name,
        trackingType: replacement.trackingType,
        exerciseSnapshot: createExerciseSnapshot(replacement),
        sets: (exercise.sets ?? []).map(() => ({ id: makeWorkoutId('routine-set'), weight: '', reps: '' })),
      } : exercise),
    }));
    setReplacingExerciseIndex(null);
  };
  const discard = (): void => {
    if (!dirty) return navigation.goBack();
    onLeaveAttempt(() => navigation.goBack());
  };
  // Validate + normalise the draft into a saveable routine (or null + an error).
  const buildSaved = (): WorkoutRoutine | null => {
    const name = draft.name.trim();
    const type = draft.type.trim();
    if (!name || !type) {
      setError(t('plans.nameAndTypeRequired'));
      return null;
    }
    if (draft.planId && !plans.some((plan) => plan.id === draft.planId)) {
      setError(t('plans.planUnavailable'));
      return null;
    }
    return {
      ...draft,
      name,
      type,
      note: optional(draft.note),
      exercises: draft.exercises.map((exercise) => ({
        ...exercise,
        sets: (exercise.sets ?? []).map(normalizeRoutineSet),
      })),
      ...normalizeAttributes(draft.attributes, draft.attributeIcons),
    };
  };
  // Overwrite the existing routine in place.
  const doUpdate = (onAfter: () => void): void => {
    if (savingRef.current) return;
    if ((route.params.mode === 'edit' || route.params.mode === 'view') && !findRoutine(route.params.routineId)) {
      return setError(t('plans.routineUnavailable'));
    }
    const saved = buildSaved();
    if (!saved) return;
    savingRef.current = true;
    if (saved.planId !== initialDraft.planId) moveRoutine(saved.id, saved.planId);
    updateRoutine(saved.id, () => saved);
    successHaptic();
    leave(onAfter);
  };
  // Create a separate new routine from the edits, in the same place as the original
  // (same plan or standalone), with a fresh id/name — the original is left untouched.
  const doSaveAsNew = (onAfter: () => void): void => {
    if (savingRef.current) return;
    const saved = buildSaved();
    if (!saved) return;
    savingRef.current = true;
    const baseName = saved.name;
    const newName = source && baseName === source.name.trim() ? t('plans.copyName', { name: baseName }) : baseName;
    createRoutine({
      ...saved,
      id: undefined,
      name: newName,
      planId: saved.planId,
      exercises: copyRoutineExercises(saved.exercises),
    });
    successHaptic();
    leave(onAfter);
  };
  const save = (): void => {
    if (creating) {
      if (savingRef.current) return;
      const saved = buildSaved();
      if (!saved) return;
      savingRef.current = true;
      createRoutine(saved);
      successHaptic();
      leave(() => navigation.goBack());
      return;
    }
    if (!dirty) {
      leave(() => navigation.goBack());
      return;
    }
    setSaveChoice({ onAfter: () => navigation.goBack() });
  };
  const removeRoutine = (): void => {
    leave(() => {
      deleteRoutine(draft.id);
      navigation.goBack();
    });
  };
  const openAttribute = (label?: string, value = ''): void => {
    setAttributeSheet({ original: label, label: label ?? '', value, icon: draft.attributeIcons?.[label ?? ''] ?? 'note' });
  };
  const saveAttribute = (next: NonNullable<AttributeSheetState>): void => {
    const label = next.label.trim();
    const value = next.value.trim();
    if (!label) return;
    const duplicate = Object.keys(draft.attributes ?? {}).some(
      (key) =>
        key !== next.original &&
        key.localeCompare(label, undefined, { sensitivity: 'accent' }) === 0,
    );
    if (duplicate) return;
    animateLayout(reducedMotion);
    change((current) => {
      const attributes = { ...(current.attributes ?? {}) };
      const attributeIcons = { ...(current.attributeIcons ?? {}) };
      if (next.original) {
        delete attributes[next.original];
        delete attributeIcons[next.original];
      }
      attributes[label] = value;
      attributeIcons[label] = next.icon;
      return { ...current, attributes, attributeIcons };
    });
    setAttributeSheet(null);
    successHaptic();
  };
  const removeAttribute = (labelArg?: string): void => {
    const label = labelArg ?? attributeSheet?.original;
    if (!label) return;
    animateLayout(reducedMotion);
    change((current) => {
      const attributes = { ...(current.attributes ?? {}) };
      const attributeIcons = { ...(current.attributeIcons ?? {}) };
      delete attributes[label];
      delete attributeIcons[label];
      return { ...current, ...normalizeAttributes(attributes, attributeIcons) };
    });
    setAttributeSheet(null);
    errorHaptic();
  };
  const renderRoutineExercise = (
    exercise: WorkoutRoutine['exercises'][number],
    index: number,
    drag?: () => void,
    isActive = false,
  ) => {
    const exerciseId = exercise.id ?? `routine-exercise-${index}`;
    if (viewing) {
      return (
        <View style={styles.exerciseRow}>
          <ReadOnlyExerciseSection
            exercise={asWorkoutExercise(viewingExercises?.[index] ?? exercise, completedRoutineSetIds, exerciseId)}
            showCompletion={false}
            showOptions
          />
        </View>
      );
    }
    const section = (
      <ExerciseSection
        index={index}
        testID={`routine-exercise-${exerciseId}`}
        exercise={withDisplayPrevious(asWorkoutExercise(exercise, completedRoutineSetIds, exerciseId), editingPrevious?.[index])}
        onTrackingChange={(_, mode) => {
          // Completion ticks here are display-only, so judge the stored sets.
          const { blocks, result } = retypeExercise(
            asWorkoutExercise(exercise, [], exerciseId),
            mode,
            () => makeWorkoutId('routine-tracking'),
          );
          change((current) => ({
            ...current,
            exercises: current.exercises.map((item, itemIndex) => (itemIndex === index ? blocks[0] : item)),
          }));
          if (result.status === 'applied' && result.cleared)
            offerDraftUndo('tracking', {
              before: exercise as WorkoutExercise,
              after: blocks[0],
              order: exerciseIds,
            });
          return Promise.resolve(result);
        }}
        addSet={() => addRoutineSet(index, change)}
        removeSet={(_, setId) => removeRoutineSet(index, setId, change)}
        removeExercise={() => {
          change((current) => ({
            ...current,
            exercises: current.exercises.filter((_, itemIndex) => itemIndex !== index),
          }));
          offerDraftUndo('removed', { before: exercise as WorkoutExercise, order: exerciseIds });
        }}
        updateSet={(_, setId, changes) => updateRoutineSet(index, setId, changes, change)}
        updateExercise={(_, changes) =>
          change((current) => ({
            ...current,
            exercises: current.exercises.map((item, itemIndex) =>
              itemIndex === index ? { ...item, ...changes } : item,
            ),
          }))
        }
        toggleSet={(_, setId) =>
          setCompletedRoutineSetIds((current) =>
            current.includes(setId)
              ? current.filter((item) => item !== setId)
              : [...current, setId],
          )
        }
        onSetCompleted={() => undefined}
        deleteRevealed={revealedExerciseId === exerciseId}
        onDeleteRevealChange={(id, revealed) => setRevealedExerciseId(revealed ? id : null)}
        collapsible
        forceCollapsed={false}
        swipeEnabled={!reorderingExercises && !isActive}
        showMoreOptions={!viewing}
        onReplaceExercise={() => setReplacingExerciseIndex(index)}
        showSetCompletion={false}
        setTargetMode="routine"
        onSetInputFocus={onSetInputFocus}
        dragHandle={
          drag && !viewing ? (
            <RoutineExerciseDragHandle
              name={exerciseText.name(exercise)}
              onDrag={drag}
              disabled={isActive}
              reorderActions={reorderAccessibility(
              index,
              draft.exercises.length,
              isActive || reorderingExercises ? undefined : (direction) => change((current) => {
                const from = current.exercises.findIndex((item, position) => (item.id ?? `routine-exercise-${position}`) === exerciseId);
                return { ...current, exercises: moveListItem(current.exercises, from, from + direction) };
              }),
            )}
            />
          ) : undefined
        }
      />
    );
    // Keep the inter-card spacing inside the draggable cell.  A FlatList
    // separator is not included in the cell's measured height, which makes
    // the dropped position drift upwards after a reorder.
    return (
      <View style={styles.exerciseRow}>
        {drag ? (
          <ShadowDecorator elevation={12} radius={14} color={theme.shadow} opacity={0.28}>
            <ScaleDecorator activeScale={1.015}>{section}</ScaleDecorator>
          </ShadowDecorator>
        ) : section}
      </View>
    );
  };
  const addExercisesButton = !viewing ? (
    <Button
      accessibilityLabel={t('plans.addExercisesToRoutine')}
      label={t('plans.addExercises')}
      icon="add"
      iconSize={17}
      variant="outline"
      onPress={() => setAddingExercises(true)}
      style={styles.addExercise}
    />
  ) : null;

  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: theme.background }]}
        enabled={Platform.OS !== 'ios'}
        behavior={Platform.OS === 'android' ? 'height' : undefined}
      >
        <View style={styles.header}>
          {!creating && !viewing ? (
            // Edit mode carries a second neutral action (options), so Cancel and
            // options join into the app's canonical divided pill instead of
            // reading as two loose circles. Save stays a standalone confirm on
            // the opposite edge — the live-workout header's pattern.
            <View style={{ width: 90 }}>
              <HeaderActionGroup testID="routine-editor-leading-actions">
                <HeaderAction
                  accessibilityLabel={t('plans.cancelEditingRoutine')}
                  icon="close"
                  iconOnly
                  variant="ghost"
                  style={joinedHeaderAction}
                  onPress={discard}
                />
                <HeaderAction
                  accessibilityLabel={t('plans.routineOptions')}
                  icon="ellipsis-horizontal"
                  iconSize={20}
                  iconOnly
                  variant="ghost"
                  style={joinedHeaderAction}
                  onPress={() => setOptionsOpen(true)}
                />
              </HeaderActionGroup>
            </View>
          ) : (
            <HeaderAction
              accessibilityLabel={t('plans.cancelEditingRoutine')}
              icon="close"
              iconOnly
              onPress={discard}
            />
          )}
          {recordHeaderTitle}
          <View style={[styles.headerActions, { width: 44, justifyContent: 'flex-end' }]}>
            {viewing ? (
              <HeaderAction
                accessibilityLabel={t('plans.routineOptions')}
                icon="ellipsis-horizontal"
                iconOnly
                onPress={() => setOptionsOpen(true)}
              />
            ) : (
              <HeaderAction
                accessibilityLabel={t('plans.saveRoutine')}
                icon="check"
                iconOnly
                variant="outline"
                tone="success"
                disabled={!draft.name.trim() || !draft.type.trim()}
                haptic="none"
                onPress={save}
              />
            )}
          </View>
          {headerElevated ? <HeaderEdge /> : null}
        </View>
        <DraggableFlatList
          ref={exerciseListRef}
          containerStyle={styles.listViewport}
          style={styles.listViewport}
          data={draft.exercises}
          keyExtractor={(exercise, index) => exercise.id ?? `routine-exercise-${index}`}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomInset }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScrollBeginDrag={Keyboard.dismiss}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          scrollsChildToFocus
          activationDistance={12}
          autoscrollThreshold={70}
          autoscrollSpeed={120}
          dragItemOverflow
          extraData={reorderingExercises}
          animationConfig={{ damping: 28, stiffness: 340, mass: 0.65, overshootClamping: true }}
          onScrollOffsetChange={handleRoutineScrollOffset}
          ListHeaderComponent={
            <View style={styles.listHeader}>{contentTitle}
              <View style={styles.sessionCard}>
                {/* The card paints `surface` itself, so publish it for nested
                    controls such as the swipeable attribute rows. */}
                <ForgeControlSurface.Provider value={theme.surface}>
                <TextInput
                  accessibilityLabel={t('plans.routineName')}
                  value={draft.name}
                  onChangeText={(name) => change((current) => ({ ...current, name }))}
                  editable={!viewing}
                  style={styles.nameInput}
                  placeholder={t('plans.routineName')}
                  placeholderTextColor={theme.muted}
                />
                <View style={styles.divider} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('plans.workoutTypeValue', { type: taxonomyText(t, 'workoutTypes', draft.type) })}
                  disabled={viewing}
                  onPress={() => {
                    selectionHaptic();
                    setTypeSheetOpen(true);
                  }}
                  style={({ pressed }) => [
                    styles.typeRow,
                    !viewing && pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.typeLabel}>{t('plans.type')}</Text>
                  <View style={[styles.typeSelection, styles.pointerEventsNone]}>
                    <View
                      style={[
                        styles.typeDot,
                        {
                          backgroundColor:
                            preferences.workoutTypes.find((type) => type.name === draft.type)?.color ??
                            theme.muted,
                        },
                      ]}
                    />
                    <Text style={styles.typeValue}>{taxonomyText(t, 'workoutTypes', draft.type)}</Text>
                  </View>
                  {!viewing && (
                    <View style={[styles.typeChevron, styles.pointerEventsNone]}>
                      <Icon name="chevron-forward" size={19} color={theme.slate} />
                    </View>
                  )}
                </Pressable>
                {(!viewing || draft.note) && (
                  <>
                    <View style={styles.divider} />
                    <TextInput
                      accessibilityLabel={t('plans.routineNote')}
                      value={draft.note || ''}
                      onChangeText={(note) => change((current) => ({ ...current, note }))}
                      editable={!viewing}
                      style={[styles.noteInput, { height: noteHeight }]}
                      placeholder={t('plans.addNote')}
                      placeholderTextColor={theme.muted}
                      multiline
                    />
                  </>
                )}
                {Object.entries(draft.attributes ?? {}).map(([label, value]) => (
                  viewing ? (
                    <ForgeAttributeRow
                      key={label}
                      icon={draft.attributeIcons?.[label] ?? 'note'}
                      label={label}
                      value={value}
                      showDivider
                    />
                  ) : (
                    // Same row language as Live Workout: tap to edit, swipe to delete.
                    <ForgeSwipeableAttributeRow
                      key={label}
                      label={label}
                      value={value}
                      icon={draft.attributeIcons?.[label] ?? 'note'}
                      divider
                      onEdit={() => openAttribute(label, value)}
                      onDelete={() => removeAttribute(label)}
                    />
                  )
                ))}
                {!viewing && (
                  <>
                    <View style={styles.divider} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('plans.addAttribute')}
                      onPress={() => openAttribute()}
                      style={({ pressed }) => [styles.addAttribute, pressed && styles.pressed]}
                    >
                      <Icon name="add" size={18} color={theme.textPrimary} />
                      <Text style={styles.addAttributeText}>{t('plans.addAttribute')}</Text>
                    </Pressable>
                  </>
                )}
                </ForgeControlSurface.Provider>
              </View>
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              <Text style={styles.sectionTitle}>{t('common.exercises')}</Text>
            </View>
          }
          ListFooterComponent={addExercisesButton}
          ListFooterComponentStyle={styles.exerciseFooter}
          onDragBegin={() => {
            // Grabbed synchronously from the handle; only flag reorder state and
            // close any revealed row here — never resize rows mid-drag.
            setRevealedExerciseId(null);
            setReorderingExercises(true);
          }}
          onDragEnd={({ data }) => {
            change((current) => ({ ...current, exercises: data }));
            setReorderingExercises(false);
          }}
          onRelease={() => setReorderingExercises(false)}
          renderItem={({ item: exercise, getIndex, drag, isActive }) => {
            const index = getIndex() ?? draft.exercises.indexOf(exercise);
            return index < 0 ? null : renderRoutineExercise(exercise, index, drag, isActive);
          }}
        />
        {!creating && (
          <ForgeActionSheet
            visible={optionsOpen}
            onClose={() => setOptionsOpen(false)}
            onClosed={onOptionsClosed}
            accessibilityLabel={t('plans.closeRoutineOptions')}
            title={t('plans.routineOptions')}
            testID="routine-options-sheet"
            actions={[
              ...(viewing ? [{
                label: t('plans.editRoutine'), icon: 'note' as const,
                onPress: () => runAfterClose(() => navigation.replace('RoutineEditor', { mode: 'edit', routineId: draft.id })),
              }] : []),
              ...(!viewing ? [{
                label: draft.planId ? t('plans.moveToStandalone') : t('plans.moveToPlan'),
                icon: 'layers' as const,
                disabled: !draft.planId && !plans[0],
                onPress: () => {
                  if (draft.planId || plans.length === 1) {
                    change((current) => ({ ...current, planId: current.planId ? undefined : plans[0]?.id }));
                  } else {
                    runAfterClose(() => setChoosingPlan(true));
                  }
                },
              }] : []),
              { label: t('plans.shareRoutine'), icon: 'share', onPress: () => runAfterClose(() => shareItem({ kind: 'routine', id: draft.id })) },
              // Leave only after the options sheet has dismissed, so Undo shows on the screen behind it.
              { label: t('plans.deleteRoutine'), icon: 'trash', tone: 'destructive', onPress: () => runAfterClose(removeRoutine) },
            ]}
          />
        )}
        {!creating && (
          <ForgeActionSheet
            visible={choosingPlan}
            onClose={() => setChoosingPlan(false)}
            accessibilityLabel={t('plans.closePlanChoice')}
            title={t('plans.moveToPlan')}
            testID="routine-plan-choice-sheet"
            actions={plans.map((plan) => ({
              label: plan.name,
              icon: 'layers' as const,
              onPress: () => change((current) => ({ ...current, planId: plan.id })),
            }))}
          />
        )}
        {!creating && (
          <ForgeActionSheet
            visible={saveChoice !== null}
            onClose={() => setSaveChoice(null)}
            accessibilityLabel={t('plans.closeSaveOptions')}
            title={t('plans.saveChangesTitle')}
            testID="routine-save-choice-sheet"
            actions={[
              { label: t('plans.updateRoutine'), icon: 'check', onPress: () => { if (saveChoice) doUpdate(saveChoice.onAfter); } },
              { label: t('plans.saveAsNewRoutine'), icon: 'copy', onPress: () => { if (saveChoice) doSaveAsNew(saveChoice.onAfter); } },
              { label: t('plans.dontSaveChanges'), icon: 'trash', tone: 'destructive', onPress: () => { if (saveChoice) leave(saveChoice.onAfter); } },
            ]}
          />
        )}
        {addingExercises && (
          <AddExerciseSheet visible workoutType={draft.type} onClose={() => setAddingExercises(false)} onSubmit={addExercises} />
        )}
        {replacingExerciseIndex !== null && (
          <AddExerciseSheet visible workoutType={draft.type} selectionLimit={1} onClose={() => setReplacingExerciseIndex(null)} onSubmit={replaceExercise} />
        )}
        <ForgeWorkoutTypeSheet
          visible={typeSheetOpen}
          onClose={() => setTypeSheetOpen(false)}
          types={preferences.workoutTypes.filter((type) => !type.hidden || type.name === draft.type)}
          selectedType={draft.type}
          onSelect={(type) => change((current) => ({ ...current, type }))}
          testID="routine-type-sheet"
        />
        {attributeSheet ? (
          <ForgeBottomSheet visible onClose={() => setAttributeSheet(null)} accessibilityLabel={t('plans.closeAttributeEditor')} surfaceTestID="routine-attribute-sheet" style={styles.attributeSheet} animateContentLayout={false}>
            {() => <ForgeAttributeEditorSheet value={attributeSheet} onClose={() => setAttributeSheet(null)} onSave={saveAttribute} onDelete={attributeSheet.original ? removeAttribute : undefined} />}
          </ForgeBottomSheet>
        ) : null}
        <ForgeConfirmationDialog
          visible={confirmation !== null}
          title={confirmation?.title ?? ''}
          message={confirmation?.message ?? ''}
          cancelLabel={confirmation?.cancelLabel ?? t('plans.keepEditing')}
          confirmLabel={confirmation?.confirmLabel ?? ''}
          testID="routine-confirmation-sheet"
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            const action = confirmation?.onConfirm;
            setConfirmation(null);
            action?.();
          }}
        />
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

function RoutineExerciseDragHandle({
  name,
  onDrag,
  disabled,
  reorderActions,
}: {
  name: string;
  onDrag: () => void;
  disabled: boolean;
  reorderActions: ReturnType<typeof reorderAccessibility>;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('plans.dragToReorder', { name })}
      pressFeedbackStyle={centeredPressFeedback(scaleUI(28), scaleUI(14), scaleUI(40))}
      accessibilityHint={t('plans.dragHint')}
      {...reorderActions}
      disabled={disabled}
      delayLongPress={180}
      onLongPress={() => {
        lightHaptic();
        onDrag();
      }}
      style={({ pressed }) => [styles.routineDragHandle, pressed && styles.pressed]}
    >
      <Icon name="drag" size={19} color={theme.muted} />
    </Pressable>
  );
}

function withDisplayPrevious(
  exercise: WorkoutExercise,
  previous: Pick<WorkoutExercise['sets'][number], 'previous' | 'previousMeasurements'>[] | undefined,
): WorkoutExercise {
  if (!previous?.some((set) => set.previous)) return exercise;
  return { ...exercise, sets: exercise.sets.map((set, index) => previous[index]?.previous ? { ...set, ...previous[index] } : set) };
}

function asWorkoutExercise(
  exercise: WorkoutRoutine['exercises'][number],
  completedSetIds: string[],
  fallbackId?: string,
): WorkoutExercise {
  const exerciseId = exercise.id ?? fallbackId ?? makeWorkoutId('routine-exercise');
  return {
    ...exercise,
    id: exerciseId,
    exerciseId: exercise.exerciseId,
    name: exercise.name,
    note: exercise.note,
    trackingType: exercise.trackingType,
    trackingOverride: exercise.trackingOverride,
    exerciseSnapshot: exercise.exerciseSnapshot,
    sets: (exercise.sets ?? []).map((set, index) => {
      const id = set.id ?? `${exerciseId}-set-${index}`;
      return {
        ...set,
        id,
        weight: set.weight ?? '',
        reps: set.reps ?? '',
        previous: set.previous,
        tag: set.tag,
        comment: set.comment,
        // Duration and distance do not have legacy string fields. Preserve
        // their structured measurements while rendering the routine draft so
        // input remains visible after the parent updates.
        measurements: set.measurements,
        plannedTargets: routineTargets(set),
        completed: completedSetIds.includes(id),
      };
    }),
  };
}

function addRoutineSet(index: number, change: RoutineDraftChange): void {
  change((current) => ({
    ...current,
    exercises: current.exercises.map((exercise, itemIndex) =>
      itemIndex === index
        ? {
            ...exercise,
            sets: [
              ...(exercise.sets ?? []),
              { id: makeWorkoutId('routine-set'), weight: '', reps: '' },
            ],
          }
        : exercise,
    ),
  }));
}

/**
 * The original Forge routine model used target-rep fields for its interval.
 * Keep that user data as a routine-only guide while removing the accidental
 * semantic link to a user-authored next-session target.
 */
function normalizeRoutineSet(set: import('../types').WorkoutSetInput): import('../types').WorkoutSetInput {
  const plannedTargets = routineTargets(set);
  const { targetWeight: _targetWeight, targetReps: _targetReps, targets: _targets, ...routineSet } = set;
  return { ...routineSet, ...(plannedTargets.length ? { plannedTargets } : {}) };
}

function routineTargets(set: import('../types').WorkoutSetInput): import('../types').SetTarget[] {
  const permitted = new Set<import('../types').SetMeasurementKind>(['reps', 'duration', 'distance']);
  // An explicit empty planned-target list means the user cleared a range. It
  // must not fall back to the legacy targetReps value and resurrect it.
  const configuredTargets = set.plannedTargets ?? set.targets;
  if (configuredTargets !== undefined) return configuredTargets.filter((target) => permitted.has(target.kind));
  if (!set.targetReps?.trim()) return [];
  const values = set.targetReps.split(/[-–—]/).map((value) => Number(value.trim())).filter(Number.isFinite);
  return values.length ? [{
    id: `${set.id ?? 'routine-set'}-planned-reps`,
    kind: 'reps',
    unit: 'count',
    minValue: values[0],
    maxValue: values[1] ?? values[0],
  }] : [];
}

function removeRoutineSet(index: number, setId: string, change: RoutineDraftChange): void {
  change((current) => ({
    ...current,
    exercises: current.exercises.map((exercise, itemIndex) =>
      itemIndex === index
        ? { ...exercise, sets: (exercise.sets ?? []).filter((set) => set.id !== setId) }
        : exercise,
    ),
  }));
}

function updateRoutineSet(
  index: number,
  setId: string,
  changes: WorkoutSetChanges,
  change: RoutineDraftChange,
): void {
  const { completed: _completed, ...setChanges } = changes;
  change((current) => ({
    ...current,
    exercises: current.exercises.map((exercise, itemIndex) =>
      itemIndex === index
        ? {
            ...exercise,
            sets: (exercise.sets ?? []).map((set) =>
              set.id === setId ? { ...set, ...setChanges } : set,
            ),
          }
        : exercise,
    ),
  }));
}


function createRoutineDraft(planId?: string): WorkoutRoutine {
  const now = Date.now();
  return {
    id: makeWorkoutId('routine-draft'),
    name: '',
    type: 'Strength',
    exercises: [],
    planId,
    createdAt: now,
    updatedAt: now,
  };
}

function cloneRoutine(routine: WorkoutRoutine): WorkoutRoutine {
  return JSON.parse(JSON.stringify(routine)) as WorkoutRoutine;
}

/** Older routines can lack exercise ids, which the editor's list and Undo find exercises by. */
function withExerciseIds(routine: WorkoutRoutine): WorkoutRoutine {
  return {
    ...routine,
    exercises: routine.exercises.map((exercise) => ({
      ...exercise,
      id: exercise.id ?? makeWorkoutId('routine-exercise'),
    })),
  };
}

function optional(value?: string): string | undefined {
  return value?.trim() || undefined;
}

function routineNoteHeight(note?: string): number {
  const visualLines = (note || '').split('\n').reduce(
    (count, line) => count + Math.max(1, Math.ceil(line.length / 42)),
    0,
  );
  return Math.max(52, Math.min(144, visualLines * 22 + 22));
}

function normalizeAttributes(
  attributes?: Record<string, string>,
  attributeIcons?: Record<string, import('../types').IconName>,
): Pick<WorkoutRoutine, 'attributes' | 'attributeIcons'> {
  const entries = Object.entries(attributes ?? {})
    .map(([label, value]) => [label.trim(), value.trim()] as const)
    .filter(([label]) => Boolean(label));
  const normalizedAttributes = entries.length ? Object.fromEntries(entries) : undefined;
  const normalizedIcons = Object.fromEntries(
    entries
      .map(([label]) => [label, attributeIcons?.[label]] as const)
      .filter((entry): entry is [string, import('../types').IconName] => Boolean(entry[1])),
  );
  return {
    attributes: normalizedAttributes,
    attributeIcons: Object.keys(normalizedIcons).length ? normalizedIcons : undefined,
  };
}

const createStyles = (theme: import('../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    header: {
      minHeight: 70,
      paddingHorizontal: scaleUI(20),
      paddingVertical: scaleUI(12),
      gap: scaleUI(12),
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    headerTitleWrap: { position: 'absolute', left: 74, right: 74, alignItems: 'center' },
    // Edit mode's leading pill (Cancel + options) is wider than the trailing
    // Save, so inset both sides equally to clear it — keeping the title centered
    // on the screen instead of shifted toward the narrower side.
    headerTitleWrapWide: { left: 112, right: 112 },
    pointerEventsNone: { pointerEvents: 'none' },
    headerTitle: { ...typeScale.headerTitle, color: theme.ink },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    listViewport: { flex: 1, minHeight: 0 },
    content: { padding: 16, paddingBottom: 50 },
    listHeader: { gap: 12, paddingBottom: 8 },
    sessionCard: {
      overflow: 'hidden',
      borderRadius: theme.cardRadius,
      backgroundColor: theme.surface,
    },
    nameInput: {
      ...typeScale.body,
      color: theme.ink,
      minHeight: 56,
      paddingHorizontal: 16,
      paddingVertical: 0,
    },
    typeLabel: {
      ...typeScale.label,
      color: theme.slate,
    },
    noteInput: {
      ...typeScale.body,
      color: theme.ink,
      minHeight: 56,
      maxHeight: 144,
      paddingHorizontal: 16,
      paddingVertical: 15,
      textAlignVertical: 'center',
      textAlign: 'left',
    },
    // Matches the 1px top divider the shared attribute rows draw in this card.
    divider: { height: 1, backgroundColor: theme.divider },
    // Edit and view share one row layout: the label on the left and the type
    // value on the right (before the edit-only chevron), so the two modes read
    // identically instead of the editor stacking the value under the label.
    typeRow: {
      minHeight: 56,
      paddingHorizontal: 16,
      paddingVertical: 7,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    typeDot: { width: 12, height: 12, borderRadius: 6 },
    typeSelection: { minWidth: 0, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 9 },
    typeValue: { ...typeScale.body, color: theme.ink, flexShrink: 1 },
    typeChevron: {
      width: 24,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    typePicker: { maxHeight: '84%', paddingBottom: 24 },
    typePickerScroll: { flexShrink: 1, minHeight: 0 },
    typePickerContent: { paddingBottom: 4 },
    addAttribute: {
      minHeight: 56,
      paddingHorizontal: 16,
      gap: 7,
      flexDirection: 'row',
      alignItems: 'center',
    },
    addAttributeText: { ...typeScale.controlLabel, color: theme.textPrimary },
    error: { ...typeScale.label, color: theme.textDestructive, paddingHorizontal: 4 },
    sectionTitle: { ...typeScale.sectionTitle, color: theme.slate },
    exerciseRow: { paddingBottom: 12 },
    exerciseFooter: { marginTop: 0 },
    routineDragHandle: {
      width: 32,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: -8,
    },
    addExercise: { minHeight: 52, borderStyle: 'dashed' },
    attributeSheet: { flexShrink: 1 },
    attributeForm: { paddingHorizontal: 20, paddingTop: 8, gap: 12 },
    attributeFields: { flexDirection: 'row', gap: 10 },
    attributeInput: {
      minHeight: 52,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderRadius: 14,
      borderColor: theme.border,
      backgroundColor: theme.input,
      color: theme.textPrimary,
      ...typeScale.body,
      flex: 1,
      flexBasis: 0,
      minWidth: 0,
    },
    pressed: { opacity: 0.55 },
  });
