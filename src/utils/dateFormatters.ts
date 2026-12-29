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
  // Portuguese writes a numbered month beside a short month name; its day then needs two digits (01/09).
  if (locale?.startsWith('pt') && options.day === 'numeric' && options.month === 'short') options = { ...options, day: '2-digit' };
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

/** Day, month and year; a locale that writes the month as a number gets `05/06/2026`, as its other dates do. */
export function formatDay(date: Date): string {
  const options = { day: 'numeric', month: 'short', year: 'numeric' } as const;
  const month = dateFormatter(options).formatToParts?.(date).find(({ type }) => type === 'month')?.value;
  return dateFormatter(month && /^\d+$/.test(month) ? { day: '2-digit', month: '2-digit', year: 'numeric' } : options).format(date);
}

/** Several languages write months in lower case. */
function startCapital(text: string): string {
  return text.charAt(0).toLocaleUpperCase(currentLocale) + text.slice(1);
}

/** A month and year used as a heading, so it starts with a capital in every language. */
export function monthHeading(date: Date, month: 'long' | 'short' = 'long'): string {
  return startCapital(dateFormatter({ month, year: 'numeric' }).format(date));
}

// The system locale can change while Forge is backgrounded.
export function refreshDateFormatters(): void {
  formatters.clear();
}
