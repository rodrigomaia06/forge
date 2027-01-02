import { test, expect } from '@playwright/test';

const routine = (reps: string) => ({
  id: 'confirm-routine',
  name: 'Confirm routine',
  type: 'Strength',
  createdAt: 1,
  updatedAt: 1,
  exercises: [
    {
      id: 'confirm-bench',
      exerciseId: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      trackingType: 'weight-reps',
      sets: [{ id: 'confirm-set', weight: reps ? '60' : '', reps }],
    },
  ],
});

async function openTracking(page: import('@playwright/test').Page, reps: string) {
  await page.addInitScript((seed) => {
    localStorage.setItem(
      '@forge/plans-v1',
      JSON.stringify({ plans: [], standaloneRoutines: [seed] }),
    );
  }, routine(reps));
  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans', exact: true }).click();
  await page.getByRole('button', { name: 'Routine actions for Confirm routine' }).click();
  await page.getByTestId('plans-options-sheet').getByRole('button', { name: 'Edit' }).click();
  await page
    .getByRole('button', { name: 'More options for Barbell Bench Press', exact: true })
    .first()
    .click();
  await page.getByRole('button', { name: 'Tracking', exact: true }).click();
  await page.getByRole('radio', { name: 'Weight + time', exact: true }).tap();
}

test('routine tracking change acts at once and Undo brings the entered sets back', async ({ page }, info) => {
  await openTracking(page, '8');
  await expect(page.getByRole('button', { name: 'Close tracking', exact: true })).toHaveCount(0);
  const bar = page.getByTestId('undo-notice');
  await expect(bar).toContainText('Tracking changed');
  await expect(bar).toContainText('Barbell Bench Press: values cleared');
  await page.screenshot({
    path: `tests/results/screenshots/fix-27-routine-tracking-undo-${info.project.name}.png`,
  });
  await bar.getByRole('button', { name: 'Undo' }).tap();
  await page.getByRole('button', { name: 'Save routine' }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem('@forge/plans-v1')!).standaloneRoutines[0].exercises[0],
      ),
    )
    .toMatchObject(routine('8').exercises[0]);
});

test('routine tracking change on empty sets offers no Undo', async ({ page }) => {
  await openTracking(page, '');
  await expect(page.getByRole('button', { name: 'Close tracking', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('undo-notice')).toHaveCount(0);
});
