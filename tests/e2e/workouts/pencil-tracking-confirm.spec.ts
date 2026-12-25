import { test, expect } from '@playwright/test';
import { exerciseCatalogById } from '../../../src/data/exerciseCatalog';
import { createExerciseSnapshot } from '../../../src/domain/exercises/exerciseSnapshot';

const bench = [...exerciseCatalogById.values()].find((i) => i.name === 'Barbell Bench Press')!;
const workout = {
  id: 'w', name: 'Push', type: 'Strength', startedAt: Date.now() - 90000, completedAt: null, note: '',
  exercises: [{
    id: 'ex', exerciseId: bench.id, name: bench.name, trackingType: bench.trackingType,
    exerciseSnapshot: createExerciseSnapshot(bench),
    sets: [{ id: 's', weight: '60', reps: '8', completed: true }],
  }],
};
test('active pencil editor retypes the one block after the discard confirmation', async ({ page }, info) => {
  await page.addInitScript((w) => {
    if (sessionStorage.getItem('s')) return;
    sessionStorage.setItem('s', '1');
    localStorage.setItem('@forge/active-workout', JSON.stringify(w));
    localStorage.setItem('@forge/completed-workouts', '[]');
  }, workout);
  await page.goto('/');
  await page.getByRole('button', { name: 'Edit live workout' }).click();
  const ed = page.getByTestId('active-workout-editor');
  await ed.getByRole('button', { name: 'More options for Barbell Bench Press', exact: true }).first().click();
  await page.getByRole('button', { name: 'Tracking', exact: true }).click();
  await page.getByRole('radio', { name: 'Weight + time', exact: true }).tap();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `tests/results/screenshots/fix-27-pencil-confirm-${info.project.name}.png` });
  await page.getByRole('button', { name: /Discard sets/ }).tap();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout')!).exercises[0].trackingOverride)).toBe('duration-weight');
  const ex = await page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout')!).exercises);
  expect(ex[0].trackingOverride).toBe('duration-weight');
  expect(ex[0].sets).toHaveLength(3);
  expect(ex[0].sets.every((s: any) => !s.completed && !s.weight)).toBe(true);
});
