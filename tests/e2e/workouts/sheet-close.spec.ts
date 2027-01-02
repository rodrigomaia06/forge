import { expect, test, type Page } from '@playwright/test';
import { exerciseCatalogById } from '../../../src/data/exerciseCatalog';
import { createExerciseSnapshot } from '../../../src/domain/exercises/exerciseSnapshot';

// The next screen comes in while the sheet leaves (useAfterSheetClose lists what still waits).
// Everything that waits for a sheet to be gone is told so from a frame callback, so holding
// those back shows what waited.
async function holdFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 5000);
  });
}

async function openLiveExercise(page: Page): Promise<void> {
  const item = [...exerciseCatalogById.values()].find(({ name }) => name === 'Barbell Bench Press')!;
  await page.addInitScript(
    (exercise) =>
      localStorage.setItem(
        '@forge/active-workout',
        JSON.stringify({ id: 'w', name: 'Push', type: 'Strength', startedAt: Date.now(), completedAt: null, exercises: [exercise] }),
      ),
    {
      id: 'ex',
      exerciseId: item.id,
      name: item.name,
      exerciseSnapshot: createExerciseSnapshot(item),
      sets: [{ id: 's', weight: '50', reps: '5', completed: false }],
    },
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Exercise options' }).click();
  await expect(page.getByTestId('action-section-Explore')).toBeVisible();
  // The entrance ends before frames are held back.
  await page.waitForTimeout(350);
}

test('a blank workout is ready to use before the sheet would have been gone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout' }).click();
  const chooser = page.getByTestId('dashboard-workout-source-chooser');
  const blank = chooser.getByRole('button', { name: 'Blank workout' });
  await expect(blank).toBeVisible();
  await page.waitForTimeout(350);
  await holdFrames(page);
  await blank.click();
  await expect(chooser).toHaveCount(0, { timeout: 2000 });
  // The press lands on the new screen: nothing of the sheet is left over it.
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click({ timeout: 2000 });
});

test('exercise information opens while the options sheet leaves, and once for two taps', async ({ page }) => {
  await openLiveExercise(page);
  await holdFrames(page);
  await page.getByRole('button', { name: 'Exercise info', exact: true }).evaluate((row: HTMLElement) => {
    row.click();
    row.click();
  });
  await expect(page.getByTestId('exercise-info-content')).toHaveCount(1, { timeout: 2000 });
  await expect(page.getByTestId('action-section-Explore')).toHaveCount(0);
});

test('leaving a session out of the count applies while the sheet leaves', async ({ page }) => {
  await openLiveExercise(page);
  await holdFrames(page);
  await page.getByRole('button', { name: /off.session/i }).click();
  await expect(page.getByTestId('action-section-Explore')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout')!).exercises[0].offSession), { timeout: 2500 })
    .toBe(true);
});
