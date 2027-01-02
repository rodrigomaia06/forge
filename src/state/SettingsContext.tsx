import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  defaultSettingsPreferences,
  loadSettingsPreferences,
  saveSettingsPreferences,
} from '../data/settingsRepository';
import type { ChildrenProps, SettingsContextValue, SettingsPreferences } from '../types';
import { createPreferencesQueue } from './preferencesQueue';

import { registerPersistenceFlush } from '../data/persistenceLifecycle';

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: ChildrenProps) {
  const [preferences, setPreferences] = useState<SettingsPreferences>(defaultSettingsPreferences);
  const [queue] = useState(() => createPreferencesQueue({
    initial: defaultSettingsPreferences,
    load: loadSettingsPreferences,
    save: saveSettingsPreferences,
    publish: setPreferences,
  }));
  const [ready, setReady] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    await queue.reload();
    setReady(true);
  }, [queue]);
  useEffect(() => {
    void queue.reload().finally(() => setReady(true));
  }, [queue]);

  useEffect(() => registerPersistenceFlush(queue.flush), [queue]);

  const updatePreferences = useCallback<SettingsContextValue['updatePreferences']>(
    (change) => queue.update(change),
    [queue],
  );

  const value = useMemo(
    () => ({ ready, preferences, updatePreferences, reload }),
    [preferences, ready, updatePreferences, reload],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
