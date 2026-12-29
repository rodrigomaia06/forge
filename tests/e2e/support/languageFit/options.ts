/**
 * The language-fit run's settings, read from the environment. There are two kinds of run:
 * - The regression check, with no settings: the two languages with the longest texts, light, on the narrower phone.
 *   It fails on text that is cut, spilled, overlapping or split inside a word.
 * - A capture for viewers, with `FIT_OUT` (folder for images and JSON): every language, theme and phone, with the
 *   comparison against English. It only records its flags.
 * `FIT_LANGS`, `FIT_AREAS` and `FIT_THEMES` (comma lists) narrow or widen either kind.
 */
import { resolve } from 'node:path';

import { INTERFACE_LANGUAGES, type Language } from '../../../../src/i18n/languages';

export type FitTheme = 'light' | 'dark';

/** The browser locale that goes with each interface language. */
export const BROWSER_LOCALE: Record<Language, string> = {
  en: 'en-US',
  'pt-PT': 'pt-PT',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  it: 'it-IT',
  ru: 'ru-RU',
};

function list<T extends string>(name: string, all: readonly T[], otherwise: readonly T[] = all): T[] {
  const wanted = process.env[name]?.split(',').map((item: string) => item.trim()).filter(Boolean);
  if (!wanted?.length) return [...otherwise];
  const unknown = wanted.filter((item: string) => !all.includes(item as T));
  if (unknown.length) throw new Error(`${name}: unknown ${unknown.join(', ')}; known: ${all.join(', ')}`);
  return wanted as T[];
}

export const fitOut = (): string | null => (process.env.FIT_OUT ? resolve(process.env.FIT_OUT) : null);
export const fitLanguages = (): Language[] => list('FIT_LANGS', INTERFACE_LANGUAGES, fitOut() ? INTERFACE_LANGUAGES : ['de', 'ru']);
export const fitThemes = (): FitTheme[] => list<FitTheme>('FIT_THEMES', ['light', 'dark'], fitOut() ? ['light', 'dark'] : ['light']);
export const fitAreas = <T extends string>(all: readonly T[]): T[] => list('FIT_AREAS', all);
