import { currentTranslate } from '../../i18n/translate';
import { formattingLocale } from '../../utils/dateFormatters';
import { addCalendarDays, calendarDateKey, calendarNames, startOfDay, startOfWeek, workoutDayTime } from '../../domain/workouts/calendarDate';
import { formatMinutesLabel } from '../../domain/workouts/presentation';
import { computeWorkoutVolume } from '../../domain/workouts/recordedSets';
import type { Workout, WeekStartsOn } from '../../types';

export { computeWorkoutVolume, startOfWeek };

function completedAt(workout: Workout): number {
  return workoutDayTime(workout);
}

export interface WeekStripDay {
  date: Date;
  label: string;
  hasWorkout: boolean;
  /** Workout type names logged that day, in order (one entry per workout). */
  types: string[];
  isToday: boolean;
  isFuture: boolean;
}

/** The seven days of the current week with per-day training presence. */
export function weekStrip(
  completedWorkouts: readonly Workout[],
  now: Date,
  weekStartsOn: WeekStartsOn = 1,
): { days: WeekStripDay[]; workoutCount: number } {
  const weekStart = startOfWeek(now, weekStartsOn);
  const weekEndExclusive = addCalendarDays(weekStart, 7).getTime();
  const typesByDay = new Map<string, string[]>();
  let workoutCount = 0;
  for (const workout of completedWorkouts) {
    const time = completedAt(workout);
    if (time >= weekStart.getTime() && time < weekEndExclusive) {
      const key = calendarDateKey(time);
      const dayTypes = typesByDay.get(key) ?? [];
      dayTypes.push(workout.type);
      typesByDay.set(key, dayTypes);
      workoutCount += 1;
    }
  }
  const { weekdayLetters } = calendarNames(currentTranslate());
  const todayKey = calendarDateKey(now);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addCalendarDays(weekStart, index);
    const key = calendarDateKey(date);
    const types = typesByDay.get(key) ?? [];
    return {
      date,
      label: weekdayLetters[(weekStartsOn + index) % 7],
      hasWorkout: types.length > 0,
      types,
      isToday: key === todayKey,
      isFuture: startOfDay(date).getTime() > startOfDay(now).getTime(),
    };
  });
  return { days, workoutCount };
}

/** This week's total training seconds plus a per-weekday breakdown for the bar chart. */
export function trainingTimeThisWeek(
  completedWorkouts: readonly Workout[],
  now: Date,
  weekStartsOn: WeekStartsOn = 1,
): { totalSeconds: number; perDaySeconds: number[] } {
  const weekStart = startOfWeek(now, weekStartsOn);
  const weekEnd = addCalendarDays(weekStart, 7).getTime();
  const perDaySeconds = new Array(7).fill(0) as number[];
  let totalSeconds = 0;
  for (const workout of completedWorkouts) {
    const time = completedAt(workout);
    if (time < weekStart.getTime() || time >= weekEnd) continue;
    const dayIndex = (new Date(time).getDay() - weekStartsOn + 7) % 7;
    const seconds = workout.durationSeconds ?? 0;
    perDaySeconds[dayIndex] += seconds;
    totalSeconds += seconds;
  }
  return { totalSeconds, perDaySeconds };
}

/**
 * This week's lifted volume against last week's, with a rounded percentage
 * delta. The comparison is like-for-like: last week only counts up to the same
 * point in its week that we have reached in this one (e.g. on a Wednesday it is
 * this-week-through-Wednesday vs last-week-through-Wednesday), so early in the
 * week the delta is not a misleading collapse against a full prior week.
 */
export function weekVolume(
  completedWorkouts: readonly Workout[],
  now: Date,
  weekStartsOn: WeekStartsOn = 1,
): { thisWeekKg: number; lastWeekKg: number; deltaPct: number | null } {
  const weekStart = startOfWeek(now, weekStartsOn);
  const thisWeekStart = weekStart.getTime();
  const thisWeekEnd = addCalendarDays(weekStart, 7).getTime();
  const lastWeekStart = addCalendarDays(weekStart, -7).getTime();
  const lastWeekCutoff = addCalendarDays(now, -7).getTime();
  let thisWeekKg = 0;
  let lastWeekKg = 0;
  for (const workout of completedWorkouts) {
    const time = completedAt(workout);
    if (time >= thisWeekStart && time < thisWeekEnd) {
      thisWeekKg += computeWorkoutVolume(workout);
    } else if (time >= lastWeekStart && time < lastWeekCutoff) {
      lastWeekKg += computeWorkoutVolume(workout);
    }
  }
  const deltaPct = lastWeekKg > 0 ? Math.round(((thisWeekKg - lastWeekKg) / lastWeekKg) * 100) : null;
  return { thisWeekKg, lastWeekKg, deltaPct };
}

/** The most recently completed workout, if any. */
export function lastCompletedWorkout(completedWorkouts: readonly Workout[]): Workout | null {
  let latest: Workout | null = null;
  for (const workout of completedWorkouts) {
    if (workout.completedAt === null) continue;
    if (!latest || completedAt(workout) > completedAt(latest)) latest = workout;
  }
  return latest;
}

/** "Xh Ym" / "Ym" from a duration in seconds. */
export function formatTrainingTime(totalSeconds: number): string {
  return formatMinutesLabel(Math.round(totalSeconds / 60));
}

/** Locale-grouped kilograms, e.g. 12450 -> "12,450 kg" in en. */
export function formatVolume(kg: number, units: import('../../types').UnitsPreference = 'metric'): string {
  const scale = units === 'imperial' ? 1 / 0.45359237 : 1;
  return `${Math.round(kg * scale).toLocaleString(formattingLocale())} ${units === 'imperial' ? 'lb' : 'kg'}`;
}

/** Milliseconds from `now` to the next local midnight (the day boundary). */
export function msUntilNextMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}
