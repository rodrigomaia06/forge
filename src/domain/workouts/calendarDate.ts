import type { Translate } from '../../i18n/translate';
import type { WeekStartsOn } from '../../types';

/** Month names and Sunday-first weekday initials in the interface language. */
export function calendarNames(t: Translate) {
  return {
    months: t('history.months').split(','),
    /** As written inside a sentence or label. */
    monthsInline: t('history.monthsInline').split(','),
    monthsShort: t('history.monthsShort').split(','),
    weekdayLetters: t('history.weekdayLetters').split(','),
  };
}

/** Local calendar-day helpers. Calendar dates must not shift with UTC conversion. */
export function startOfDay(value: Date): Date {
  const result = new Date(value);
  result.setHours(0, 0, 0, 0);
  return result;
}

export function addCalendarDays(value: Date, days: number): Date {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
}

export function startOfWeek(value: Date, weekStartsOn: WeekStartsOn = 1): Date {
  const start = startOfDay(value);
  return addCalendarDays(start, -((start.getDay() - weekStartsOn + 7) % 7));
}

export function calendarDateKey(value: Date | number): string {
  const date = typeof value === 'number' ? new Date(value) : value;
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function parseCalendarDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const parts = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!parts) return fallback;
  const date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  return Number.isNaN(date.getTime()) ? fallback : date;
}

/** The instant that decides a workout's calendar day: its start, so an overnight workout stays on the day it began. */
export function workoutDayTime(workout: { startedAt: number }): number {
  return workout.startedAt;
}
