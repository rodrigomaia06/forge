const formatters = new Map<string, Intl.DateTimeFormat>();
let currentLocale: string | undefined;

/**
 * Locale for every date and number people read. It follows the interface language; the LanguageProvider sets
 * it. Data formats such as en-CA dates pass their own locale instead.
 */
export function formattingLocale(): string | undefined {
  return currentLocale;
}

export function setFormattingLocale(locale: string | undefined): void {
  currentLocale = locale;
}

export function dateFormatter(
  options: Intl.DateTimeFormatOptions,
  locale: string | undefined = currentLocale,
): Intl.DateTimeFormat {
  const key = JSON.stringify([
    locale ?? null,
    Object.entries(options).sort(([a], [b]) => a.localeCompare(b)),
  ]);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}

// The system locale can change while Forge is backgrounded.
export function refreshDateFormatters(): void {
  formatters.clear();
}
