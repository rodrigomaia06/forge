/**
 * What a group or equipment name typed in the custom-exercise form means, in the stored English. A built-in one
 * typed as the exercise language shows it resolves to that built-in, so no translated twin is saved. The user's own
 * names win over that, and anything else is returned as typed.
 */
import type { Language } from '../../i18n/languages';

export function resolveTypedName(
  typed: string,
  existing: readonly string[],
  builtIn: readonly string[],
  language: Language,
  label: (stored: string) => string,
): string {
  const wanted = typed.trim().toLocaleLowerCase();
  if (language === 'en' || !wanted) return typed;
  if (existing.some((name) => !builtIn.includes(name) && name.toLocaleLowerCase() === wanted)) return typed;
  return builtIn.find((name) => label(name).toLocaleLowerCase() === wanted) ?? typed;
}
