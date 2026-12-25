import { expect, test } from '@playwright/test';
import { calendarDateKey, workoutDayTime } from '../../src/domain/workouts/calendarDate';
import { endForTimeOfDay, futureTimingError, moveWorkoutToDate, resolveEditedDuration, timingEdited } from '../../src/domain/workouts/editedDuration';

const T = Date.UTC(2026, 2, 1, 10);
const HOUR = 3_600_000;

test.describe('history editor duration', () => {
  test('untouched interval keeps a manual duration', () => {
    const original = { startedAt: T, completedAt: T + 3 * HOUR, durationSeconds: 2700 };
    expect(timingEdited(original, original)).toBe(false);
    expect(resolveEditedDuration(original, original)).toBe(2700);
  });

  test('untouched imported workout without duration stays saveable', () => {
    const original = { startedAt: T, completedAt: T };
    expect(resolveEditedDuration(original, original)).toBeUndefined();
  });

  test('moving start or end recomputes from the interval', () => {
    const original = { startedAt: T, completedAt: T + 3 * HOUR, durationSeconds: 2700 };
    expect(resolveEditedDuration(original, { ...original, completedAt: T + HOUR })).toBe(3600);
    expect(resolveEditedDuration(original, { ...original, startedAt: T + HOUR })).toBe(7200);
  });

  test('a new workout always derives the duration', () => {
    expect(resolveEditedDuration(null, { startedAt: T, completedAt: T + 2 * HOUR })).toBe(7200);
  });
});

test.describe('overnight workouts', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m).getTime();

  test('an end time before the start time means the next day', () => {
    expect(endForTimeOfDay(at(1, 23), at(1, 1))).toBe(at(2, 1));
    expect(endForTimeOfDay(at(1, 10), at(1, 11))).toBe(at(1, 11));
    expect(endForTimeOfDay(at(1, 10), at(1, 10))).toBe(at(1, 10));
  });

  test('changing the date keeps clock times and the overnight offset', () => {
    expect(moveWorkoutToDate(at(1, 23), at(2, 1), new Date(2026, 3, 10))).toEqual({
      startedAt: new Date(2026, 3, 10, 23).getTime(),
      completedAt: new Date(2026, 3, 11, 1).getTime(),
    });
    expect(moveWorkoutToDate(at(1, 10), at(1, 11), new Date(2026, 0, 5))).toEqual({
      startedAt: new Date(2026, 0, 5, 10).getTime(),
      completedAt: new Date(2026, 0, 5, 11).getTime(),
    });
  });

  test('an overnight workout lands on its start day', () => {
    const workout = { startedAt: at(1, 23), completedAt: at(2, 1) };
    expect(calendarDateKey(workoutDayTime(workout))).toBe(calendarDateKey(new Date(2026, 2, 1)));
  });

  test('future start or end is rejected', () => {
    const now = at(1, 11);
    expect(futureTimingError(at(1, 10), at(1, 10, 30), now)).toBeNull();
    expect(futureTimingError(at(1, 12), at(1, 13), now)).toBe('Start time cannot be in the future.');
    expect(futureTimingError(at(1, 10), at(1, 23, 59), now)).toBe('End time cannot be in the future.');
  });
});
