import { expect, test } from '@playwright/test';
import { resolveEditedDuration, timingEdited } from '../../src/domain/workouts/editedDuration';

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
