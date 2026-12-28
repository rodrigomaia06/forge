import { Settings } from 'react-native';

/**
 * The phone's first language as a locale tag. On iOS the default Intl locale reports a language the app bundle
 * declares, and Forge's declares only English, so read the person's own language list instead.
 */
export function deviceLocale(): string {
  const languages: unknown = Settings.get('AppleLanguages');
  const first: unknown = Array.isArray(languages) ? languages[0] : undefined;
  return typeof first === 'string' && first
    ? first
    : Intl.DateTimeFormat().resolvedOptions().locale;
}
