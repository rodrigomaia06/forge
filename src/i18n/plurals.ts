import type { Language } from './languages';

export type PluralCategory = 'one' | 'few' | 'many' | 'other';

/** The categories a whole-number count can take, and so the forms each language must translate. */
export const PLURAL_CATEGORIES: Record<Language, readonly PluralCategory[]> = {
  en: ['one', 'other'],
  'pt-PT': ['one', 'other'],
  es: ['one', 'other'],
  fr: ['one', 'other'],
  de: ['one', 'other'],
  it: ['one', 'other'],
  ru: ['one', 'few', 'many'],
};

/**
 * CLDR cardinal rules for the supported languages. Hermes documents Collator, DateTimeFormat and NumberFormat
 * only, so Intl.PluralRules cannot be relied on.
 * shortcut: the "many" form es, fr, it and pt use for exact millions is left out; no Forge count reaches it.
 */
export function pluralCategory(language: Language, count: number): PluralCategory {
  const n = Math.abs(count);
  if (language === 'ru') {
    if (!Number.isInteger(n)) return 'other';
    const lastTwo = n % 100;
    const last = n % 10;
    if (last === 1 && lastTwo !== 11) return 'one';
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'few';
    return 'many';
  }
  if (language === 'fr') return n < 2 ? 'one' : 'other';
  return n === 1 ? 'one' : 'other';
}
