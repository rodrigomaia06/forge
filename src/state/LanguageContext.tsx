/**
 * Resolved interface and exercise languages for the whole app. Consumers subscribe through context, so a
 * language change also reaches mounted, memoised screens; it changes only when a language does.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { exerciseText, type ExerciseText } from '../domain/exercises/exerciseText';
import {
  resolveExerciseLanguage,
  resolveFormattingLocale,
  resolveInterfaceLanguage,
  type Language,
} from '../i18n/languages';
import { setCurrentLanguage, translator, type Translate } from '../i18n/translate';
import type { ChildrenProps } from '../types';
import { refreshDateFormatters, setFormattingLocale } from '../utils/dateFormatters';
import { deviceLocale } from '../utils/deviceLocale';
import { useSettings } from './SettingsContext';

interface LanguageContextValue {
  interfaceLanguage: Language;
  exerciseLanguage: Language;
  t: Translate;
  exerciseText: ExerciseText;
}

/** English until the provider mounts, so the loading screen can translate too. */
const LanguageContext = createContext<LanguageContextValue>({
  interfaceLanguage: 'en',
  exerciseLanguage: 'en',
  t: translator('en'),
  exerciseText: exerciseText('en'),
});

export function LanguageProvider({ children }: ChildrenProps) {
  const { interfaceLanguage: interfacePreference, exerciseLanguage: exercisePreference } =
    useSettings().preferences;
  const [locale, setLocale] = useState(deviceLocale);
  useEffect(() => {
    // The phone's language and region can change while Forge is in the background.
    const refresh = () => {
      refreshDateFormatters();
      setLocale(deviceLocale());
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    if (Platform.OS === 'web') window.addEventListener('languagechange', refresh);
    return () => {
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('languagechange', refresh);
    };
  }, []);

  const interfaceLanguage = resolveInterfaceLanguage(interfacePreference, locale);
  const exerciseLanguage = resolveExerciseLanguage(exercisePreference, interfacePreference, locale);
  const formattingLocale = resolveFormattingLocale(interfaceLanguage, locale);
  const value = useMemo(() => {
    // Set before the children render: plain helpers read both without a hook.
    setFormattingLocale(formattingLocale);
    setCurrentLanguage(interfaceLanguage);
    return {
      interfaceLanguage,
      exerciseLanguage,
      t: translator(interfaceLanguage),
      exerciseText: exerciseText(exerciseLanguage),
    };
  }, [exerciseLanguage, formattingLocale, interfaceLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

/** Interface text. `t` is stable until the language changes, so list it in hook dependencies. */
export function useT(): Translate {
  return useContext(LanguageContext).t;
}

/** Exercise names, groups, variations and equipment for display, never for storage. */
export function useExerciseText(): ExerciseText {
  return useContext(LanguageContext).exerciseText;
}
