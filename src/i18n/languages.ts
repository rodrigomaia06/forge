/**
 * Which languages exist, which are offered, and how a preference plus the phone's language resolves to one.
 * English is canonical: anything unsupported or incomplete falls back to it.
 */
export type Language = 'en' | 'pt-PT' | 'es' | 'fr' | 'de' | 'it' | 'ru';

/** Languages offered for the interface. Add one here only once every message has its translation. */
export const INTERFACE_LANGUAGES: readonly Language[] = ['en', 'pt-PT', 'es', 'fr', 'de', 'it', 'ru'];
/** Languages offered for exercise names, groups, variations and equipment. */
export const EXERCISE_LANGUAGES: readonly Language[] = ['en', 'pt-PT', 'es', 'fr', 'de', 'it', 'ru'];

/** Each language in its own words, so it can be found whatever the current interface language is. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  'pt-PT': 'Português (Portugal)',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  ru: 'Русский',
};

export type InterfaceLanguagePreference = 'system' | Language;
export type ExerciseLanguagePreference = 'interface' | Language;

const primarySubtag = (tag: string): string => tag.split(/[-_]/)[0].toLowerCase();

/** Matches on the primary subtag, so every Portuguese locale, pt-BR included, gets European Portuguese. */
export function matchLanguage(locale: string, offered: readonly Language[]): Language {
  return offered.find((language) => primarySubtag(language) === primarySubtag(locale)) ?? 'en';
}

export function resolveInterfaceLanguage(
  preference: InterfaceLanguagePreference,
  deviceLocale: string,
  offered: readonly Language[] = INTERFACE_LANGUAGES,
): Language {
  if (preference === 'system') return matchLanguage(deviceLocale, offered);
  return offered.includes(preference) ? preference : 'en';
}

/**
 * "Same as interface" follows what the person asked the interface to be, not what it fell back to: a phone in a
 * language that only has exercise translations still gets them.
 */
export function resolveExerciseLanguage(
  preference: ExerciseLanguagePreference,
  interfacePreference: InterfaceLanguagePreference,
  deviceLocale: string,
  offered: readonly Language[] = EXERCISE_LANGUAGES,
): Language {
  return resolveInterfaceLanguage(preference === 'interface' ? interfacePreference : preference, deviceLocale, offered);
}

/**
 * Locale for dates and numbers. It speaks the interface language and keeps the phone's region where the
 * language does not name its own, so an English interface on a Portuguese phone still writes day before month.
 */
export function resolveFormattingLocale(interfaceLanguage: Language, deviceLocale: string): string {
  if (interfaceLanguage.includes('-')) return interfaceLanguage;
  const device = deviceLocale.replace(/_/g, '-');
  if (primarySubtag(device) === interfaceLanguage) return device;
  const region = device.split('-').slice(1).find((part) => /^([A-Za-z]{2}|\d{3})$/.test(part));
  return region ? `${interfaceLanguage}-${region.toUpperCase()}` : interfaceLanguage;
}
