/** The phone's first language as a locale tag. Android and web report it as the default Intl locale. */
export function deviceLocale(): string {
  return Intl.DateTimeFormat().resolvedOptions().locale;
}
