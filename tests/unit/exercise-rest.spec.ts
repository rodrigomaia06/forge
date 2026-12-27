import { expect, test } from '@playwright/test';
import { exerciseRestSeconds } from '../../src/domain/rest/exerciseRest';

const exercise = (snapshotRest?: number) =>
  ({ exerciseId: 'x', exerciseSnapshot: { id: 'x', restSeconds: snapshotRest } }) as never;

test('override beats snapshot, snapshot beats catalogue, none leaves the default', () => {
  const catalog = [{ id: 'x', restSeconds: 60 }];
  expect(exerciseRestSeconds(exercise(120), { x: 45 }, catalog)).toBe(45);
  expect(exerciseRestSeconds(exercise(120), {}, catalog)).toBe(120);
  expect(exerciseRestSeconds(exercise(), {}, catalog)).toBe(60);
  expect(exerciseRestSeconds(exercise(), {}, [])).toBeUndefined();
});
