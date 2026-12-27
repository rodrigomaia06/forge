import { expect, test } from '@playwright/test';
import { groupByPeriod } from '../../src/domain/workouts/historyGroups';
import type { Workout } from '../../src/types';

const at = (day: number): Workout =>
  ({ id: `w${day}`, name: 'W', type: 'Strength', startedAt: new Date(2025, 5, day, 12).getTime(), completedAt: new Date(2025, 5, day, 13).getTime(), exercises: [], note: '' }) as unknown as Workout;

// Sat 14 Jun 2025 and Sun 15 Jun 2025 are adjacent; Mon 16 Jun is "now".
test('week grouping follows the week-start setting', () => {
  const now = new Date(2025, 5, 18, 9); // Wed
  const ws = [at(14), at(15), at(16)];
  const monday = groupByPeriod(ws, now, 1);
  expect(monday.map((g) => g.workouts.length)).toEqual([1, 2]); // Mon 16 | Sat+Sun
  const sunday = groupByPeriod(ws, now, 0);
  expect(sunday.map((g) => g.workouts.length)).toEqual([2, 1]); // Sun+Mon | Sat
});
