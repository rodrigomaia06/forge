import { expect, test } from '@playwright/test';
import { canonicalMeasurementText, displayMeasurementText, trackingFieldLabel, trackingModeLabel } from '../../src/domain/exercises/tracking';
import { describeImplausibleSetValue, type ImplausibleSetValue } from '../../src/domain/workouts/setPlausibility';
import { buildWarmupPlan } from '../../src/domain/workouts/warmup';

test('L3 plausibility warning uses imperial units', () => {
  const issue: ImplausibleSetValue = {
    exerciseId: 'bench-press', exerciseName: 'Bench Press', setNumber: 2,
    kind: 'weight', value: 544.311, reason: 'limit',
  };
  expect(describeImplausibleSetValue(issue, 'imperial')).toBe('Bench Press, set\u00a02: 1,200\u00a0lb');
});

test('L4 warm-up ramp for 225 lb uses whole 5 lb steps', () => {
  const plan = buildWarmupPlan(225 / 2.2046226218, 5, 'imperial');
  expect(plan.length).toBeGreaterThan(0);
  const shownLb = plan.map((set) => Number(displayMeasurementText(set.weight, 'weight', 'imperial')));
  for (const lb of shownLb) expect(lb % 5, `shown ${shownLb.join(', ')} lb`).toBe(0);
});

test('E1 imperial-entered weight and distance show rounded values after switching to metric', () => {
  const weight = canonicalMeasurementText('135', 'weight', 'imperial');
  const distance = canonicalMeasurementText('5', 'distance', 'imperial');
  expect(displayMeasurementText(weight, 'weight', 'metric')).toBe('61.235');
  expect(displayMeasurementText(distance, 'distance', 'metric')).toBe('8.047');
  // Typing and stored metric values are left as entered.
  expect(displayMeasurementText('5.', 'weight', 'metric')).toBe('5.');
  expect(displayMeasurementText('70.50', 'weight', 'metric')).toBe('70.50');
});

test('E11 Tracking label has no unit for imperial users', () => {
  expect(trackingModeLabel('weight-reps')).toBe('Weight + reps');
  expect(trackingFieldLabel('weight-reps', 'weight', 'imperial')).toBe('lb');
});
