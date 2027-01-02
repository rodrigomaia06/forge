import { registerPersistenceFlush } from '../data/persistenceLifecycle';
import { persistWorkoutFinish } from '../data/workoutFinishRepository';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import {
  appendCompletedWorkout,
  deleteCompletedWorkoutRecord,
  loadWorkoutState,
  restoreCompletedWorkoutRecord,
  saveActiveWorkout,
  updateCompletedWorkoutRecord,
} from '../data/workoutRepository';
import type {
  ChildrenProps,
  StartWorkoutOptions,
  Workout,
  WorkoutContextValue,
  WorkoutExercise,
  WorkoutExerciseInput,
  WorkoutSetChanges,
} from '../types';
import {
  addExerciseToWorkout,
  addExercisesToWorkout,
  addSetToWorkout,
  createWorkout,
  removeExerciseFromWorkout,
  removeSetFromWorkout,
  toggleWorkoutSet,
  hasWorkToPreserve,
  makeWorkoutId,
  replaceWorkoutExercise,
  addWarmupSetsToWorkout,
  updateWorkoutExercise,
  updateWorkoutSet,
  recordRestTimerSample,
} from './workoutMutations';
import { withPreviousForAppended, withPreviousRefreshed } from '../domain/workouts/nextSessionTargets';
import { useActiveWorkoutState } from './useActiveWorkoutState';
import { createActiveWorkoutWriter } from './activeWorkoutWriter';
import { currentTranslate } from '../i18n/translate';
import { putBack } from '../data/uniqueById';
import { useT } from './LanguageContext';
import { endUndo, shortName, useUndo, type UndoOffer } from './undo';
import { useExerciseUndo, type ExerciseChange } from './exerciseUndo';
import { NOTICE_DURATION } from './noticeQueue';
import { restoreExercise, restoreStartTime, type ChangedExercise, type StartTime } from './undoMutations';

const WorkoutContext = createContext<WorkoutContextValue | null>(null);
const ActiveWorkoutContext = createContext<Workout | null>(null);

export function WorkoutProvider({ children }: ChildrenProps) {
  const [activeWorkout, setActiveState, requestTrackingChange] = useActiveWorkoutState();
  const [completedWorkouts, setCompletedWorkouts] = useState<Workout[]>([]);
  const [unreadableWorkoutCount, setUnreadableWorkoutCount] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [ready, setReady] = useState(false);
  const [activeSaveError, setActiveSaveError] = useState(false);
  const [writer] = useState(() => createActiveWorkoutWriter(saveActiveWorkout, setActiveSaveError));
  const activeSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTransitionRef = React.useRef<Promise<unknown> | null>(null);
  const activeHydratedRef = React.useRef(false);
  const lastSyncedWorkoutRef = React.useRef<Workout | null>(null);
  const activeWorkoutRef = React.useRef<Workout | null>(null);
  activeWorkoutRef.current = activeWorkout;
  const completedWorkoutsRef = React.useRef<Workout[]>(completedWorkouts);
  completedWorkoutsRef.current = completedWorkouts;

  const clearActiveSaveTimer = useCallback(() => {
    if (activeSaveTimerRef.current !== null) clearTimeout(activeSaveTimerRef.current);
    activeSaveTimerRef.current = null;
  }, []);

  const t = useT();
  const { offerUndo, deleteFailed } = useUndo();
  const offerExerciseUndo = useExerciseUndo();
  // A removal and its Undo are stored at once, not after the pause that groups typed values.
  const saveAtOnce = React.useRef(false);

  const setActiveWorkout = useCallback((update: React.SetStateAction<Workout | null>) => {
    if (!activeTransitionRef.current) setActiveState(update);
  }, [setActiveState]);

  const applyPersistedActive = useCallback((workout: Workout | null) => {
    lastSyncedWorkoutRef.current = workout;
    activeWorkoutRef.current = workout;
    setActiveState(workout);
    setActiveSaveError(false);
  }, [setActiveState]);

  const runActiveTransition = useCallback(<T,>(transition: () => Promise<T>): Promise<T> => {
    clearActiveSaveTimer();
    const pending = Promise.resolve().then(transition);
    activeTransitionRef.current = pending;
    const clear = () => {
      if (activeTransitionRef.current === pending) activeTransitionRef.current = null;
    };
    void pending.then(clear, clear);
    return pending;
  }, [clearActiveSaveTimer]);

  const retryActiveSave = useCallback(async () => {
    if (activeTransitionRef.current) await activeTransitionRef.current;
    const workout = activeWorkoutRef.current;
    if (!activeHydratedRef.current || !workout || activeTransitionRef.current) return true;
    clearActiveSaveTimer();
    const saved = await writer.enqueue(workout);
    if (saved && activeWorkoutRef.current === workout) lastSyncedWorkoutRef.current = workout;
    return saved;
  }, [clearActiveSaveTimer, writer]);

  useEffect(() => registerPersistenceFlush(async () => {
    if (!(await retryActiveSave())) throw new Error(currentTranslate()('live.activeSaveFailed'));
  }), [retryActiveSave]);

  const reload = useCallback(async (): Promise<void> => {
    if (activeTransitionRef.current) await activeTransitionRef.current;
    await runActiveTransition(async () => {
      await writer.stop();
      try {
        const state = await loadWorkoutState(true);
        applyPersistedActive(state.activeWorkout);
        setCompletedWorkouts(state.completedWorkouts);
        setUnreadableWorkoutCount(state.unreadableWorkoutCount ?? 0);
        activeHydratedRef.current = true;
        setLoadError(false);
      } catch {
        activeHydratedRef.current = false;
        setLoadError(true);
      } finally {
        setReady(true);
      }
    });
  }, [applyPersistedActive, runActiveTransition, writer]);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    if (!ready || loadError || !activeWorkout || activeTransitionRef.current ||
      activeWorkout === lastSyncedWorkoutRef.current) return undefined;
    clearActiveSaveTimer();
    activeSaveTimerRef.current = setTimeout(() => {
      activeSaveTimerRef.current = null;
      void retryActiveSave();
    }, saveAtOnce.current ? 0 : 300);
    saveAtOnce.current = false;
    return clearActiveSaveTimer;
  }, [activeWorkout, clearActiveSaveTimer, retryActiveSave, ready, loadError]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void retryActiveSave();
    });
    return () => subscription.remove();
  }, [retryActiveSave]);

  const startWorkout = useCallback(
    async (options: StartWorkoutOptions = {}): Promise<Workout | null> => {
      if (activeTransitionRef.current || !activeHydratedRef.current) return null;
      if (activeWorkoutRef.current) return activeWorkoutRef.current;
      const workout = createWorkout(options);
      return runActiveTransition(async () => {
        try {
          await saveActiveWorkout(workout);
          applyPersistedActive(workout);
          return workout;
        } catch {
          return null;
        }
      });
    },
    [applyPersistedActive, runActiveTransition],
  );

  // Fill "previous" for the exercises just appended, from prior history — so an
  // ad-hoc add shows last-session values like a routine-started exercise does.
  const withAddedPrevious = (previous: Workout | null, next: Workout | null): Workout | null => {
    if (!next) return next;
    const added = next.exercises.length - (previous?.exercises.length ?? 0);
    if (added <= 0) return next;
    return { ...next, exercises: withPreviousForAppended(next.exercises, added, completedWorkoutsRef.current) };
  };

  const addExercise = useCallback((exercise: WorkoutExerciseInput | string): void => {
    if (!(typeof exercise === 'string' ? exercise : exercise.name).trim()) return;
    setActiveWorkout((current) => withAddedPrevious(current, addExerciseToWorkout(current, exercise)),
    );
  }, [setActiveWorkout]);

  const addExercises = useCallback((exercises: readonly WorkoutExerciseInput[]): void => {
    if (!exercises.length) return;
    setActiveWorkout((current) => withAddedPrevious(current, addExercisesToWorkout(current, exercises)),
    );
  }, [setActiveWorkout]);

  const addSet = useCallback((exerciseId: string): void => {
    setActiveWorkout((current) => addSetToWorkout(current, exerciseId));
  }, [setActiveWorkout]);

  const removeSet = useCallback((exerciseId: string, setId: string): void => {
    setActiveWorkout((current) => removeSetFromWorkout(current, exerciseId, setId));
  }, [setActiveWorkout]);

  const updateForUndo = useCallback((workoutId: string, update: (workout: Workout) => Workout) => {
    saveAtOnce.current = true;
    setActiveWorkout((current) => (current?.id === workoutId ? update(current) : current));
  }, [setActiveWorkout]);

  /** Changes one exercise and offers Undo. `after` gives what takes its place; without it, it goes. */
  const changeExercise = useCallback((
    change: ExerciseChange,
    exerciseId: string,
    after?: (workout: Workout, before: WorkoutExercise) => WorkoutExercise,
  ): void => {
    const workout = activeWorkoutRef.current;
    const shown = workout?.exercises.find((item) => item.id === exerciseId);
    if (!workout || !shown || activeTransitionRef.current) return;
    // Filled by the state update, so it also holds an edit that was still queued. React can run an update
    // twice with the same workout; the second run must give the same new ids.
    let applied: { from: Workout; to: Workout; changed: ChangedExercise } | undefined;
    updateForUndo(workout.id, (current) => {
      if (applied?.from === current) return applied.to;
      const before = current.exercises.find((item) => item.id === exerciseId);
      if (!before) return current;
      const replaced = after?.(current, before);
      const to = replaced
        ? { ...current, exercises: current.exercises.map((item) => (item === before ? replaced : item)) }
        : (removeExerciseFromWorkout(current, exerciseId) as Workout);
      const order = current.exercises.map((item) => item.id);
      applied = { from: current, to, changed: { before, after: replaced, order } };
      return to;
    });
    const newId = makeWorkoutId('exercise');
    offerExerciseUndo(change, shown, { cleared: change === 'replaced' && hasWorkToPreserve(shown), live: true }, () => {
      updateForUndo(workout.id, (current) =>
        applied
          ? { ...current, exercises: restoreExercise(current.exercises, applied.changed, newId) }
          : current,
      );
      return true;
    });
  }, [offerExerciseUndo, updateForUndo]);

  const removeExercise = useCallback(
    (exerciseId: string): void => changeExercise('removed', exerciseId),
    [changeExercise],
  );

  const replaceExercise = useCallback<WorkoutContextValue['replaceExercise']>(
    (exerciseId, replacement) =>
      changeExercise('replaced', exerciseId, (workout, before) => {
        const next = replaceWorkoutExercise(before, replacement);
        return withPreviousRefreshed(
          workout.exercises.map((item) => (item === before ? next : item)),
          exerciseId,
          completedWorkoutsRef.current,
        )[workout.exercises.indexOf(before)];
      }),
    [changeExercise],
  );

  const startReset = React.useRef<{ before: StartTime; startedAt: number; automatic: boolean; offer: UndoOffer } | null>(null);
  const resetStartTime = useCallback((): void => {
    const workout = activeWorkoutRef.current;
    if (!workout || activeTransitionRef.current) return;
    const resetAt = Date.now();
    // A double tap resets twice: while the first bar would still be up, Undo gives back the start from before it.
    const last = startReset.current;
    const before = last?.startedAt === workout.startedAt && resetAt - last.startedAt < NOTICE_DURATION ? last.before : workout;
    updateForUndo(workout.id, (current) => ({
      ...current,
      startedAt: resetAt,
      durationSeconds: current.automaticTimeTracking === false ? 0 : undefined,
    }));
    const offer = offerUndo({
      name: t('live.startTime'),
      text: t('live.startTimeReset'),
      live: true,
      restore: () => {
        updateForUndo(workout.id, (current) => restoreStartTime(current, before, resetAt));
        return true;
      },
    });
    startReset.current = {
      before,
      startedAt: resetAt,
      automatic: workout.automaticTimeTracking !== false,
      offer,
    };
  }, [offerUndo, t, updateForUndo]);
  // A start time or tracking mode chosen after the reset is the newer decision.
  useEffect(() => {
    const reset = startReset.current;
    if (!reset || !activeWorkout) return;
    if (
      activeWorkout.startedAt === reset.startedAt &&
      (activeWorkout.automaticTimeTracking !== false) === reset.automatic
    ) return;
    startReset.current = null;
    reset.offer.end();
  }, [activeWorkout]);

  const updateExercise = useCallback((exerciseId: string, changes: import('../types').WorkoutExerciseChanges): void => {
    setActiveWorkout((current) => updateWorkoutExercise(current, exerciseId, changes));
  }, [setActiveWorkout],
  );

  const addWarmupSets = useCallback((exerciseId: string, sets: readonly { weight: string; reps: string }[]): void => {
    if (!sets.length) return;
    setActiveWorkout((current) => addWarmupSetsToWorkout(current, exerciseId, sets));
  }, [setActiveWorkout],
  );

  const updateSet = useCallback(
    (exerciseId: string, setId: string, changes: WorkoutSetChanges): void => {
      setActiveWorkout((current) => updateWorkoutSet(current, exerciseId, setId, changes));
    },
    [setActiveWorkout],
  );

  const toggleSet = useCallback((exerciseId: string, setId: string): void => {
    setActiveWorkout((current) => toggleWorkoutSet(current, exerciseId, setId));
  }, [setActiveWorkout]);

  const updateActiveWorkout = useCallback((update: (workout: Workout) => Workout): void => {
    setActiveWorkout((current) => (current ? update(current) : current));
  }, [setActiveWorkout]);

  const changeTracking = useCallback<WorkoutContextValue['changeTracking']>(
    async (blockId, mode) => {
      const workout = activeWorkoutRef.current;
      if (!workout || activeTransitionRef.current) return { status: 'failed' };
      saveAtOnce.current = true;
      const result = await requestTrackingChange(blockId, mode, completedWorkoutsRef.current);
      if (result.status === 'applied' && result.cleared) {
        const changed = { ...result.cleared, order: workout.exercises.map((item) => item.id) };
        const newId = makeWorkoutId('exercise');
        offerExerciseUndo('tracking', changed.before, { cleared: true, live: true }, () => {
          updateForUndo(workout.id, (current) => ({
            ...current,
            exercises: restoreExercise(current.exercises, changed, newId),
          }));
          return true;
        });
      }
      return result;
    },
    [offerExerciseUndo, requestTrackingChange, updateForUndo],
  );

  const cancelWorkout = useCallback(async (): Promise<boolean> => {
    const current = activeWorkoutRef.current;
    if (!current || activeTransitionRef.current) return false;
    endUndo('live');
    return runActiveTransition(async () => {
      await writer.stop();
      try {
        await saveActiveWorkout(null);
        applyPersistedActive(null);
        return true;
      } catch {
        await writer.enqueue(current);
        return false;
      }
    });
  }, [applyPersistedActive, runActiveTransition, writer]);

  const finishWorkout = useCallback(
    async (choice: import('../types').FinishRoutineChoice): Promise<Workout | null> => {
      const current = activeWorkoutRef.current;
      if (!current || activeTransitionRef.current) return null;
      endUndo('live');
      return runActiveTransition(async () => {
        const endedAt = Date.now();
        const draft = recordRestTimerSample({
          ...current,
          completedAt: endedAt,
          durationSeconds: current.automaticTimeTracking === false
            ? Math.max(1, current.durationSeconds ?? 0)
            : Math.max(1, Math.round((endedAt - current.startedAt) / 1000)),
        }, 0);
        await writer.stop();
        try {
          const finished = await persistWorkoutFinish(draft, choice);
          applyPersistedActive(null);
          setCompletedWorkouts((workouts) => [
            finished,
            ...workouts.filter((entry) => entry.id !== finished.id),
          ]);
          return finished;
        } catch {
          await writer.enqueue(current);
          return null;
        }
      });
    },
    [applyPersistedActive, runActiveTransition, writer],
  );

  const createCompletedWorkout = useCallback(async (workout: Workout): Promise<void> => {
    await appendCompletedWorkout(workout);
    setCompletedWorkouts((current) => [workout, ...current.filter((entry) => entry.id !== workout.id)]);
  }, []);

  const updateCompletedWorkout = useCallback(
    async (workoutId: string, update: (workout: Workout) => Workout): Promise<void> => {
      const existing = completedWorkoutsRef.current.find((workout) => workout.id === workoutId);
      if (!existing) return;
      const updated = update(existing);
      // A History editor navigates away directly after Save. Persist this single
      // record before navigation so a provider remount cannot restore the prior
      // snapshot — and without rewriting the rest of the archive. State follows
      // the write, so a failed write never leaves memory ahead of storage.
      await updateCompletedWorkoutRecord(updated);
      setCompletedWorkouts((current) =>
        current.map((workout) => (workout.id === workoutId ? updated : workout)),
      );
    },
    [],
  );

  const deleteCompletedWorkout = useCallback((workoutId: string): void => {
    const workout = completedWorkoutsRef.current.find((item) => item.id === workoutId);
    if (!workout) return;
    const order = completedWorkoutsRef.current.map((item) => item.id);
    const name = workout.name || t('common.workout');
    const putWorkoutBack = () =>
      setCompletedWorkouts((current) => putBack(current, [workout], order));
    completedWorkoutsRef.current = completedWorkoutsRef.current.filter((item) => item !== workout);
    setCompletedWorkouts((current) => current.filter((item) => item.id !== workoutId));
    // `false` when the delete could not be stored; otherwise the record as it was stored.
    const deleted = deleteCompletedWorkoutRecord(workoutId).catch(() => false as const);
    const offer = offerUndo({
      name,
      text: t('common.itemDeleted', { name: shortName(name) }),
      restore: async () => {
        const record = await deleted;
        if (record) await restoreCompletedWorkoutRecord(workoutId, record);
        else if (record === null) await appendCompletedWorkout(workout);
        putWorkoutBack();
        return true;
      },
    });
    void deleted.then((record) => {
      if (record !== false || !offer.end()) return;
      putWorkoutBack();
      deleteFailed(name, () => deleteCompletedWorkout(workoutId));
    });
  }, [deleteFailed, offerUndo, t]);

  // The live workout is delivered through its own context so that a per-keystroke
  // edit only re-renders the screen actually showing it (ActiveWorkoutScreen).
  // Everything else — the archive, ready flag, stable actions, and the workout's
  // identity/start-time scalars — lives in a value whose identity does NOT change
  // on a keystroke, so idle tabs and rows stop re-rendering during set entry.
  const activeWorkoutId = activeWorkout?.id ?? null;
  const activeWorkoutStartedAt = activeWorkout?.startedAt ?? null;
  const activeWorkoutSetCount = activeWorkout
    ? activeWorkout.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0)
    : 0;
  const value = useMemo(
    () => ({
      ready,
      loadError,
      unreadableWorkoutCount,
      activeSaveError,
      retryActiveSave,
      reload,
      activeWorkoutId,
      activeWorkoutStartedAt,
      activeWorkoutSetCount,
      completedWorkouts,
      startWorkout,
      addExercise,
      addExercises,
      addSet,
      removeSet,
      removeExercise,
      replaceExercise,
      resetStartTime,
      updateExercise,
      addWarmupSets,
      updateSet,
      toggleSet,
      updateActiveWorkout,
      changeTracking,
      cancelWorkout,
      finishWorkout,
      createCompletedWorkout,
      deleteCompletedWorkout,
      updateCompletedWorkout,
    }),
    [
      ready,
      loadError,
      unreadableWorkoutCount,
      activeSaveError,
      retryActiveSave,
      reload,
      activeWorkoutId,
      activeWorkoutStartedAt,
      activeWorkoutSetCount,
      completedWorkouts,
      startWorkout,
      addExercise,
      addExercises,
      addSet,
      removeSet,
      removeExercise,
      replaceExercise,
      resetStartTime,
      updateExercise,
      addWarmupSets,
      updateSet,
      toggleSet,
      updateActiveWorkout,
      changeTracking,
      cancelWorkout,
      finishWorkout,
      createCompletedWorkout,
      deleteCompletedWorkout,
      updateCompletedWorkout,
    ],
  );
  return (
    <WorkoutContext.Provider value={value}>
      <ActiveWorkoutContext.Provider value={activeWorkout}>{children}</ActiveWorkoutContext.Provider>
    </WorkoutContext.Provider>
  );
}

export function useWorkouts(): WorkoutContextValue {
  const context = useContext(WorkoutContext);
  if (!context) throw new Error('useWorkouts must be used inside WorkoutProvider');
  return context;
}

/**
 * The live active workout. Isolated from useWorkouts so that consumers reading
 * only the archive/actions never re-render while a set is being typed.
 */
export function useActiveWorkout(): Workout | null {
  return useContext(ActiveWorkoutContext);
}
