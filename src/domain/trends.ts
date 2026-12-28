import { currentTranslate } from '../i18n/translate';

/**
 * The one set of day windows every day-based trend selector offers, so a trend
 * period means the same thing on the measurements page, the dashboard tiles and
 * their settings, and the muscle-heatmap detail. Week-based windows (volume,
 * balance) keep their own scale.
 */
export const TREND_DAY_OPTIONS = [7, 30, 90] as const;

export type TrendDays = (typeof TREND_DAY_OPTIONS)[number];

/** Compact selector label, e.g. `30d`. */
export function trendDayLabel(days: number): string {
  return currentTranslate()('common.daysShort', { count: days });
}

/**
 * Splits date-sorted entries (oldest first, `YYYY-MM-DD` keys) at a window's first day.
 * The chart series starts from the last entry before the window, so a short window
 * with few or no entries still shows where the value stood; with no entry inside the
 * window that value is drawn flat to today.
 */
export function trendWindow<T extends { date: string }>(sorted: T[], cutoffKey: string): { inWindow: T[]; series: T[] } {
  const inWindow = sorted.filter((entry) => entry.date >= cutoffKey);
  const before = sorted.filter((entry) => entry.date < cutoffKey).at(-1);
  if (!before) return { inWindow, series: inWindow };
  return { inWindow, series: inWindow.length ? [before, ...inWindow] : [before, before] };
}
