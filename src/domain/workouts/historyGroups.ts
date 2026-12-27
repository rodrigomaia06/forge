import type { WeekStartsOn, Workout } from '../../types';
import { startOfWeek, workoutDayTime } from './calendarDate';

export interface HistoryGroup {
  key: string;
  label: string;
  workouts: Workout[];
}

export function groupByPeriod(workouts: Workout[], now: Date = new Date(), weekStartsOn: WeekStartsOn = 1): HistoryGroup[] {
  const current = startOfWeek(now, weekStartsOn);
  const groups = new Map<string, HistoryGroup>();
  [...workouts]
    .sort((a, b) => workoutDayTime(b) - workoutDayTime(a))
    .forEach((workout) => {
      const date = new Date(workoutDayTime(workout));
      if (Number.isNaN(date.getTime())) return;
      const week = startOfWeek(date, weekStartsOn);
      const key = week.toISOString().slice(0, 10);
      if (!groups.has(key))
        groups.set(key, { key, label: periodLabel(week, current), workouts: [] });
      groups.get(key)?.workouts.push(workout);
    });
  return [...groups.values()];
}
function periodLabel(week: Date, current: Date): string {
  const days = Math.round((current.getTime() - week.getTime()) / 86400000);
  if (days <= 0) return 'This week';
  if (days <= 7) return 'Last week';
  return `${Math.floor(days / 7)} weeks ago`;
}
