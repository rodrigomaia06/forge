import {
  canonicalizeExerciseRecord,
  remapRetiredCsvMappings,
  remapRetiredExerciseSettings,
} from './exerciseCanonicalization';

/** The slice of the SQLite connection the migrations use, so tests can drive them with a fake. */
export type MigrationDatabase = {
  getFirstAsync<T>(sql: string, ...params: string[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: string[]): Promise<T[]>;
  runAsync(sql: string, ...params: string[]): Promise<unknown>;
};

export const RETIRED_EXERCISE_IDS_MIGRATION_KEY = 'retired-exercise-ids-v6';

export function canonicalizeStoredValue<T>(value: T, preserveRecordedTracking: boolean): T {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value))
    return value.map((child) => canonicalizeStoredValue(child, preserveRecordedTracking)) as T;
  const record = value as Record<string, unknown>;
  const migrated = Object.fromEntries(
    Object.entries(record).map(([key, child]) => [
      key,
      canonicalizeStoredValue(child, preserveRecordedTracking),
    ]),
  );
  if (Array.isArray(migrated.exercises)) {
    migrated.exercises = migrated.exercises.map((exercise) =>
      exercise && typeof exercise === 'object'
        ? canonicalizeExerciseRecord(exercise as Record<string, unknown>, preserveRecordedTracking)
        : exercise,
    );
  }
  return migrated as T;
}

/**
 * Duplicate catalogue exercises were merged into one kept id (catalogue version 8). Rewrites
 * stored workouts, routines, plans, per-exercise preferences and saved CSV matches that still
 * name a retired id. Idempotent: re-running changes nothing, and the completion marker is
 * written last so an interrupted run simply repeats.
 */
export async function migrateRetiredExerciseIds(db: MigrationDatabase): Promise<void> {
  if (
    await db.getFirstAsync(
      'SELECT value FROM forge_meta WHERE key = ?',
      RETIRED_EXERCISE_IDS_MIGRATION_KEY,
    )
  )
    return;
  for (const table of ['plans', 'workouts', 'routines']) {
    const rows = await db.getAllAsync<{ id: string; value_json: string }>(
      `SELECT id, value_json FROM ${table}`,
    );
    for (const row of rows) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(row.value_json);
      } catch {
        continue;
      }
      const migrated = JSON.stringify(canonicalizeStoredValue(parsed, table === 'workouts'));
      if (migrated !== row.value_json)
        await db.runAsync(`UPDATE ${table} SET value_json = ? WHERE id = ?`, migrated, row.id);
    }
  }
  const preferences = await db.getFirstAsync<{ value_json: string }>(
    'SELECT value_json FROM preferences WHERE id = 1',
  );
  if (preferences) {
    try {
      const migrated = JSON.stringify(
        remapRetiredExerciseSettings(JSON.parse(preferences.value_json) as object),
      );
      if (migrated !== preferences.value_json)
        await db.runAsync('UPDATE preferences SET value_json = ? WHERE id = 1', migrated);
    } catch {
      /* unreadable preferences are left for the defensive reader */
    }
  }
  const mappings = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM forge_meta WHERE key = ?',
    'csv-exercise-mappings-v1',
  );
  if (mappings) {
    try {
      const migrated = JSON.stringify(
        remapRetiredCsvMappings(JSON.parse(mappings.value) as Record<string, string>),
      );
      if (migrated !== mappings.value)
        await db.runAsync(
          'UPDATE forge_meta SET value = ? WHERE key = ?',
          migrated,
          'csv-exercise-mappings-v1',
        );
    } catch {
      /* an unreadable saved match list is reported by its own loader */
    }
  }
  await db.runAsync(
    'INSERT OR REPLACE INTO forge_meta (key, value) VALUES (?, ?)',
    RETIRED_EXERCISE_IDS_MIGRATION_KEY,
    '1',
  );
}
