import { registerPersistenceFlush } from '../data/persistenceLifecycle';
import { persistWorkoutFinish } from '../data/workoutFinishRepository';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import {
  appendCompletedWorkout,
  deleteCompletedWorkoutRecord,
  loadWorkoutState,
  saveActiveWorkout,
  updateCompletedWorkoutRecord,
} from '../data/workoutRepository';
import type {
  ChildrenProps,
  StartWorkoutOptions,
  Workout,
  WorkoutContextValue,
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
  addWarmupSetsToWorkout,
  updateWorkoutExercise,
  updateWorkoutSet,
  recordRestTimerSample,
} from './workoutMutations';
import { withPreviousForAppended } from '../domain/workouts/nextSessionTargets';
import { useActiveWorkoutState } from './useActiveWorkoutState';
import { createActiveWorkoutWriter } from './activeWorkoutWriter';
import { currentTranslate } from '../i18n/translate';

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
    }, 300);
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

  const removeExercise = useCallback((exerciseId: string): void => {
    setActiveWorkout((current) => removeExerciseFromWorkout(current, exerciseId));
  }, [setActiveWorkout]);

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
    (blockId, mode, confirmed = false) => activeTransitionRef.current
      ? Promise.resolve({ status: 'failed' })
      : requestTrackingChange(blockId, mode, confirmed, completedWorkoutsRef.current),
    [requestTrackingChange],
  );

  const cancelWorkout = useCallback(async (): Promise<boolean> => {
    const current = activeWorkoutRef.current;
    if (!current || activeTransitionRef.current) return false;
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
    setCompletedWorkouts((current) => current.filter((workout) => workout.id !== workoutId));
    void deleteCompletedWorkoutRecord(workoutId);
  }, []);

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
