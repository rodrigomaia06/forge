import type { PlansState, SettingsPreferences, Workout } from '../types';
import type { ForgeDatabase } from './database';
import type { ExerciseCatalogItem } from './exerciseCatalog';
import { hasSavedId } from './savedRecordValidation';
import { uniqueById } from './uniqueById';

const marker = 'legacy-v1-migrated';
export const legacyRecoveryPrefix = 'legacy-v1-recovery:';
const keys = [
  '@forge/active-workout',
  '@forge/completed-workouts',
  '@forge/plans-v1',
  '@forge/settings-preferences',
  '@forge/custom-exercises',
] as const;
type LegacyKey = (typeof keys)[number];
type LegacyStorage = {
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiRemove(keys: readonly string[]): Promise<void>;
};
type MigrationDatabase = Pick<ForgeDatabase, 'getFirstAsync' | 'runAsync' | 'withTransactionAsync'>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const hasStart = (value: unknown): value is Workout =>
  hasSavedId(value) && Number.isFinite((value as unknown as Workout).startedAt);

export async function migrateLegacyWorkoutData(db: MigrationDatabase, storage: LegacyStorage) {
  const prior = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM forge_meta WHERE key = ?', marker,
  );
  if (prior?.value === 'empty') return;
  if (!prior) {
    const source = new Map(await storage.multiGet(keys));
    const damaged = new Set<LegacyKey>();
    const parse = (key: LegacyKey): unknown => {
      const raw = source.get(key);
      if (raw == null) return null;
      try { return JSON.parse(raw); }
      catch { damaged.add(key); return null; }
    };
    const records = <T extends { id: string }>(
      key: LegacyKey,
      value: unknown,
      valid: (item: unknown) => boolean = hasSavedId,
    ): T[] => {
      if (value == null) return [];
      if (!Array.isArray(value)) { damaged.add(key); return []; }
      if (!value.every(valid)) damaged.add(key);
      return uniqueById(value.filter(valid) as T[]);
    };

    const [activeKey, completedKey, plansKey, preferencesKey, exercisesKey] = keys;
    const active = parse(activeKey);
    if (active != null && !hasStart(active)) damaged.add(activeKey);
    const completed = records<Workout>(completedKey, parse(completedKey),
      (workout) => hasStart(workout) && Number.isFinite(workout.completedAt));
    const planState = parse(plansKey);
    if (planState != null && !isObject(planState)) damaged.add(plansKey);
    const planData = isObject(planState) ? planState : {};
    const plans = records<PlansState['plans'][number]>(plansKey, planData.plans);
    const routines = uniqueById([
      ...records<PlansState['standaloneRoutines'][number]>(plansKey, planData.standaloneRoutines),
      ...plans.flatMap((plan) =>
        records<PlansState['standaloneRoutines'][number]>(plansKey, plan.routines)
          .map((routine) => ({ ...routine, planId: plan.id })),
      ),
    ]);
    const prefsValue = parse(preferencesKey);
    if (prefsValue != null && !isObject(prefsValue)) damaged.add(preferencesKey);
    const prefs = isObject(prefsValue) ? {
      ...prefsValue,
      workoutTypes: records<SettingsPreferences['workoutTypes'][number]>(preferencesKey, prefsValue.workoutTypes),
      dailyMeasurementDefinitions: records<SettingsPreferences['dailyMeasurementDefinitions'][number]>(preferencesKey, prefsValue.dailyMeasurementDefinitions),
      dailyMeasurementEntries: records<SettingsPreferences['dailyMeasurementEntries'][number]>(preferencesKey, prefsValue.dailyMeasurementEntries),
    } : null;
    const exercises = records<ExerciseCatalogItem>(exercisesKey, parse(exercisesKey));

    await db.withTransactionAsync(async () => {
      // Ignore existing rows so an upgrade also resumes a previous partial import without overwriting newer values.
      if (prefs) await db.runAsync('INSERT OR IGNORE INTO preferences (id, value_json) VALUES (1, ?)', JSON.stringify(prefs));
      for (const [position, plan] of plans.entries())
        await db.runAsync('INSERT OR IGNORE INTO plans (id, position, value_json) VALUES (?, ?, ?)', plan.id, position, JSON.stringify({ ...plan, routines: undefined }));
      for (const [position, routine] of routines.entries())
        await db.runAsync('INSERT OR IGNORE INTO routines (id, plan_id, position, value_json) VALUES (?, (SELECT id FROM plans WHERE id = ?), ?, ?)', routine.id, routine.planId ?? null, position, JSON.stringify(routine));
      for (const workout of completed) {
        await db.runAsync(
          'INSERT INTO workouts (id, is_active, completed_at, started_at, value_json) VALUES (?, 0, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET is_active = 0, completed_at = excluded.completed_at, started_at = excluded.started_at, value_json = excluded.value_json WHERE workouts.is_active = 1',
          workout.id, workout.completedAt, workout.startedAt, JSON.stringify(workout),
        );
      }
      if (hasStart(active))
        await db.runAsync('INSERT OR IGNORE INTO workouts (id, is_active, completed_at, started_at, value_json) VALUES (?, 1, NULL, ?, ?)', active.id, active.startedAt, JSON.stringify(active));
      for (const exercise of exercises)
        await db.runAsync('INSERT OR IGNORE INTO custom_exercises (id, value_json) VALUES (?, ?)', exercise.id, JSON.stringify(exercise));
      if (prefs)
        for (const [position, type] of prefs.workoutTypes.entries())
          await db.runAsync('INSERT OR IGNORE INTO workout_types (id, archived, position, value_json) VALUES (?, ?, ?, ?)', type.id, type.hidden ? 1 : 0, position, JSON.stringify(type));
      for (const key of damaged)
        await db.runAsync('INSERT OR IGNORE INTO forge_meta (key, value) VALUES (?, ?)', legacyRecoveryPrefix + key, source.get(key)!);
      await db.runAsync(
        'INSERT INTO forge_meta (key, value) VALUES (?, ?)',
        marker,
        keys.some((key) => source.get(key) != null) ? '1' : 'empty',
      );
    });
  }
  // A cleanup failure must leave the upgraded SQLite records usable and can retry on the next launch.
  await storage.multiRemove(keys).catch(() => undefined);
}
