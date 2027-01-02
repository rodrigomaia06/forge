/** Deletes of what the settings hold (measures, their records, workout types, logs), each with its Undo. */
import { useCallback } from 'react';
import { clearDiagnostics, restoreDiagnostics } from '../data/diagnosticsRepository';
import { putBack } from '../data/uniqueById';
import { taxonomyText } from '../i18n/taxonomy';
import type {
  DailyMeasurementDefinition,
  DailyMeasurementEntry,
  WorkoutTypePreference,
} from '../types';
import { useT } from './LanguageContext';
import { useSettings } from './SettingsContext';
import { shortName, useUndo } from './undo';
import {
  findDeletedMeasure,
  restoreMeasure,
  restoreMeasurement,
  unhideWorkoutType,
  type DeletedMeasure,
} from './undoMutations';

export function useMeasurementUndo() {
  const t = useT();
  const { updatePreferences } = useSettings();
  const { offerUndo, deleteFailed } = useUndo();

  const deleteMeasure = useCallback(
    async (definition: DailyMeasurementDefinition): Promise<void> => {
      let deleted: DeletedMeasure | null = null;
      const saved = await updatePreferences((current) => {
        deleted = findDeletedMeasure(current, definition.id);
        return {
          dailyMeasurementDefinitions: current.dailyMeasurementDefinitions.filter(
            (item) => item.id !== definition.id,
          ),
          dailyMeasurementEntries: current.dailyMeasurementEntries.filter(
            (entry) => entry.definitionId !== definition.id,
          ),
        };
      });
      if (!saved) return deleteFailed(definition.name, () => void deleteMeasure(definition));
      const measure = deleted as DeletedMeasure | null;
      if (!measure) return;
      offerUndo({
        name: definition.name,
        text: t('common.itemDeleted', { name: shortName(definition.name) }),
        detail: measure.entries.length
          ? t('measurements.recordsDeleted', { count: measure.entries.length })
          : undefined,
        restore: () => updatePreferences((current) => restoreMeasure(current, measure)),
      });
    },
    [deleteFailed, offerUndo, t, updatePreferences],
  );

  /** `name` says which record it is. */
  const deleteRecord = useCallback(
    async (entry: DailyMeasurementEntry, name: string): Promise<void> => {
      let order: string[] = [];
      const saved = await updatePreferences((current) => {
        order = current.dailyMeasurementEntries.map((item) => item.id);
        return {
          dailyMeasurementEntries: current.dailyMeasurementEntries.filter(
            (item) => item.id !== entry.id,
          ),
        };
      });
      if (!saved) return deleteFailed(name, () => void deleteRecord(entry, name));
      // A second Delete for the same record: the first one holds the way back.
      if (!order.includes(entry.id)) return;
      offerUndo({
        name,
        text: t('common.itemDeleted', { name: shortName(name) }),
        restore: () =>
          updatePreferences((current) => ({
            dailyMeasurementEntries: restoreMeasurement(
              current.dailyMeasurementEntries,
              entry,
              order,
            ),
          })),
      });
    },
    [deleteFailed, offerUndo, t, updatePreferences],
  );

  return { deleteMeasure, deleteRecord };
}

/** A type that workouts or routines use can only be hidden, because they find it by its name. */
export function mustHideWorkoutType(type: WorkoutTypePreference, referenced: boolean): boolean {
  return type.source === 'builtIn' || Boolean(type.hasReferencedData) || referenced;
}

export function useRemoveWorkoutType() {
  const t = useT();
  const { updatePreferences } = useSettings();
  const { offerUndo } = useUndo();
  /**
   * Hides or deletes a type and returns false when that could not be stored. `edits` are unsaved changes
   * that a hide stores with it, so its Undo takes them back too.
   */
  return useCallback(
    async (
      type: WorkoutTypePreference,
      referenced: boolean,
      edits: Partial<WorkoutTypePreference> = {},
    ): Promise<boolean> => {
      const hide = mustHideWorkoutType(type, referenced);
      let before: WorkoutTypePreference | undefined;
      let order: string[] = [];
      const saved = await updatePreferences(({ workoutTypes }) => {
        before = workoutTypes.find((item) => item.id === type.id);
        order = workoutTypes.map((item) => item.id);
        return {
          workoutTypes: hide
            ? workoutTypes.map((item) =>
                item.id === type.id
                  ? {
                      ...item,
                      ...edits,
                      hidden: true,
                      hasReferencedData: item.hasReferencedData || referenced,
                    }
                  : item,
              )
            : workoutTypes.filter((item) => item.id !== type.id),
        };
      });
      const removed = before as WorkoutTypePreference | undefined;
      if (!saved || !removed || (hide && removed.hidden)) return saved;
      const name = taxonomyText(t, 'workoutTypes', hide ? (edits.name ?? removed.name) : removed.name);
      offerUndo({
        name,
        text: t(hide ? 'common.itemHidden' : 'common.itemDeleted', { name: shortName(name) }),
        restore: () =>
          updatePreferences(({ workoutTypes }) => ({
            workoutTypes: hide
              ? unhideWorkoutType(workoutTypes, removed, edits)
              : putBack(workoutTypes, [removed], order),
          })),
      });
      return true;
    },
    [offerUndo, t, updatePreferences],
  );
}

export function useClearLogs() {
  const t = useT();
  const { offerUndo, deleteFailed } = useUndo();
  return useCallback(async (): Promise<void> => {
    const clear = async (): Promise<void> => {
      const name = t('settings.logs');
      try {
        const cleared = await clearDiagnostics();
        if (cleared === null) return;
        offerUndo({
          name,
          text: t('dataTransfer.logsCleared'),
          restore: async () => {
            await restoreDiagnostics(cleared);
            return true;
          },
        });
      } catch {
        deleteFailed(name, () => void clear());
      }
    };
    await clear();
  }, [deleteFailed, offerUndo, t]);
}
