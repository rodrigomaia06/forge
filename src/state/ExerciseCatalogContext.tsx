import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { exerciseCatalog, type ExerciseCatalogItem } from '../data/exerciseCatalog';
import { warmCatalogIndex } from '../domain/exercises/catalogSelectors';
import { customVariationKey as variationKey } from '../domain/exercises/customIdentity';
import { loadCustomExercises, saveCustomExercises } from '../data/exerciseRepository';
import { putBack } from '../data/uniqueById';
import { useLanguage } from './LanguageContext';
import { shortName, useUndo, type UndoOffer } from './undo';
import type { ChildrenProps } from '../types';

type ExerciseCatalogContextValue = {
  exercises: ExerciseCatalogItem[];
  customExercises: ExerciseCatalogItem[];
  /** Returns false when the item was dropped as a duplicate variation (nothing persisted). */
  addCustomExercise: (exercise: ExerciseCatalogItem) => boolean;
  /** Returns false when the edit would collide with another variation (nothing persisted). */
  updateCustomExercise: (exercise: ExerciseCatalogItem) => boolean;
  /** `detail` is a second line for the Undo bar. */
  removeCustomExercise: (id: string, detail?: string) => void;
  reload: () => Promise<void>;
};

const ExerciseCatalogContext = createContext<ExerciseCatalogContextValue | null>(null);

function withoutDuplicateVariations(exercises: ExerciseCatalogItem[]): ExerciseCatalogItem[] {
  const seen = new Set<string>();
  return exercises.filter((exercise) => {
    const key = variationKey(exercise);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function ExerciseCatalogProvider({ children }: ChildrenProps) {
  const { exerciseLanguage, exerciseText, t } = useLanguage();
  const { offerUndo, deleteFailed } = useUndo();
  const [customExercises, setList] = useState<ExerciseCatalogItem[]>([]);
  // The list of now, for an Undo that runs after later changes.
  const listRef = useRef(customExercises);
  const setCustomExercises = (next: ExerciseCatalogItem[]): void => {
    listRef.current = next;
    setList(next);
  };
  const lastRemoved = useRef<{ key: string; offer: UndoOffer } | null>(null);
  const reload = React.useCallback(async (): Promise<void> => {
    const loaded = await loadCustomExercises();
    const unique = withoutDuplicateVariations(loaded);
    setCustomExercises(unique);
    if (unique.length !== loaded.length) await saveCustomExercises(unique);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  // Warm the search/facet index for the bundled catalogue once per language, in idle chunks,
  // so the first exercise picker or browser opens without a synchronous
  // normalization spike on the phone.
  useEffect(() => {
    warmCatalogIndex(exerciseCatalog, exerciseLanguage);
  }, [exerciseLanguage]);
  // Persistence is computed and dispatched outside the state updater so it isn't
  // double-invoked under StrictMode/concurrent rendering, and so the caller can
  // learn whether the write actually happened (duplicate → dropped).
  const save = (next: ExerciseCatalogItem[], changed?: ExerciseCatalogItem): Promise<void> => {
    // Two exercises cannot be the same variation, so taking a deleted one's place ends its Undo.
    if (changed && lastRemoved.current?.key === variationKey(changed)) lastRemoved.current.offer.end();
    setCustomExercises(next);
    return saveCustomExercises(next);
  };
  const addCustomExercise = (exercise: ExerciseCatalogItem): boolean => {
    const next = withoutDuplicateVariations([...listRef.current, exercise]);
    if (next.length === listRef.current.length) return false;
    void save(next, exercise);
    return true;
  };
  const updateCustomExercise = (exercise: ExerciseCatalogItem): boolean => {
    const mapped = listRef.current.map((item) => (item.id === exercise.id ? exercise : item));
    const next = withoutDuplicateVariations(mapped);
    // The edit would collide with another existing variation, which the dedup
    // would silently drop — reject it instead of destroying a record.
    if (next.length !== mapped.length) return false;
    void save(next, exercise);
    return true;
  };
  const removeCustomExercise = (id: string, detail?: string): void => {
    const removed = listRef.current.find((item) => item.id === id);
    if (!removed) return;
    const order = listRef.current.map((item) => item.id);
    const without = () => listRef.current.filter((item) => item.id !== id);
    const back = () => putBack(listRef.current, [removed], order);
    const name = exerciseText.catalogName(removed);
    // After a failed write: a write queued behind it can have stored the list it was not part of.
    const settle = (next: ExerciseCatalogItem[]) => void save(next).catch(() => undefined);
    const saved = save(without());
    const offer = offerUndo({
      name,
      text: t('common.itemDeleted', { name: shortName(name) }),
      detail,
      restore: () =>
        save(back()).then(
          () => true,
          () => {
            settle(without());
            return false;
          },
        ),
    });
    lastRemoved.current = { key: variationKey(removed), offer };
    saved.catch(() => {
      if (!offer.end()) return;
      settle(back());
      deleteFailed(name, () => removeCustomExercise(id, detail));
    });
  };
  const value = useMemo(
    () => ({
      exercises: [...exerciseCatalog, ...customExercises],
      customExercises,
      addCustomExercise,
      updateCustomExercise,
      removeCustomExercise,
      reload,
    }),
    [customExercises, reload, exerciseText, t],
  );
  return (
    <ExerciseCatalogContext.Provider value={value}>{children}</ExerciseCatalogContext.Provider>
  );
}

export function useExerciseCatalog(): ExerciseCatalogContextValue {
  const context = useContext(ExerciseCatalogContext);
  if (!context) throw new Error('useExerciseCatalog must be used inside ExerciseCatalogProvider');
  return context;
}
