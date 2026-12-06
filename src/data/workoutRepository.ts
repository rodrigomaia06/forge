import type { Workout, WorkoutState } from '../types';
import { database, withDatabaseTransaction } from './database';
import { normalizePersistedWorkout } from './workoutNormalization';

export const completedWorkoutUpsert = `
  INSERT INTO workouts (id, is_active, completed_at, started_at, value_json)
  VALUES (?, 0, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    is_active = excluded.is_active,
    completed_at = excluded.completed_at,
    started_at = excluded.started_at,
    value_json = excluded.value_json
`;

export async function loadWorkoutState(allowUnreadableHistory = false): Promise<WorkoutState> {
  const db = await database();
  const rows = await db.getAllAsync<{ value_json: string; is_active: number }>('SELECT value_json, is_active FROM workouts ORDER BY completed_at DESC');
  let activeWorkout: Workout | null = null;
  const completedWorkouts: Workout[] = [];
  let unreadableWorkoutCount = 0;
  for (const row of rows) {
    try {
      const workout = normalizePersistedWorkout(JSON.parse(row.value_json) as Workout);
      if (row.is_active === 1) activeWorkout = workout;
      else completedWorkouts.push(workout);
    } catch (error) {
      // Only the read-only app projection may omit a damaged history row. A
      // transfer must fail before it exports or rewrites an incomplete archive.
      if (row.is_active === 1 || !allowUnreadableHistory) throw error;
      unreadableWorkoutCount += 1;
    }
  }
  if (allowUnreadableHistory) {
    const recovery = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM forge_meta WHERE key IN (?, ?)',
      'legacy-v1-recovery:@forge/active-workout',
      'legacy-v1-recovery:@forge/completed-workouts',
    );
    unreadableWorkoutCount += recovery?.count ?? 0;
  }
  return {
    activeWorkout,
    completedWorkouts,
    ...(unreadableWorkoutCount ? { unreadableWorkoutCount } : {}),
  };
}

export async function saveActiveWorkout(workout: Workout | null): Promise<void> {
  await withDatabaseTransaction(async (db) => {
    const normalized = workout ? normalizePersistedWorkout(workout) : null;
    if (normalized && await db.getFirstAsync(
      'SELECT 1 FROM workouts WHERE id = ? AND is_active = 0', normalized.id,
    )) throw new Error('This workout was already finished.');
    await db.runAsync('DELETE FROM workouts WHERE is_active = 1');
    if (normalized) await db.runAsync(
      'INSERT INTO workouts (id, is_active, completed_at, started_at, value_json) VALUES (?, 1, NULL, ?, ?)',
      normalized.id, normalized.startedAt, JSON.stringify(normalized),
    );
  });
}

export async function saveCompletedWorkouts(workouts: Workout[]): Promise<void> {
  await withDatabaseTransaction(async (db) => {
    await db.runAsync('DELETE FROM workouts WHERE is_active = 0');
    for (const workout of workouts.map(normalizePersistedWorkout)) {
      await db.runAsync(
        completedWorkoutUpsert,
        workout.id,
        workout.completedAt,
        workout.startedAt,
        JSON.stringify(workout),
      );
    }
  });
}

/** Adds one completed workout without replacing the existing history archive. */
export async function appendCompletedWorkout(workout: Workout): Promise<void> {
  await withDatabaseTransaction(async (db) => {
    const normalized = normalizePersistedWorkout(workout);
    await db.runAsync(
      completedWorkoutUpsert,
      normalized.id,
      normalized.completedAt,
      normalized.startedAt,
      JSON.stringify(normalized),
    );
  });
}

/** Rewrites one completed workout in place, leaving the rest of the archive untouched. */
export async function updateCompletedWorkoutRecord(workout: Workout): Promise<void> {
  await appendCompletedWorkout(workout);
}

/** Removes one completed workout without rewriting the rest of the archive. */
export async function deleteCompletedWorkoutRecord(workoutId: string): Promise<void> {
  await withDatabaseTransaction(async (db) => {
    await db.runAsync('DELETE FROM workouts WHERE id = ? AND is_active = 0', workoutId);
  });
}
