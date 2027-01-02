import { expect, test, type Page } from '@playwright/test';

const bar = (page: Page) => page.getByTestId('resume-workout-notice');
const failure = (page: Page) => page.getByTestId('plans-save-error');

const runningWorkout = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem('@forge/active-workout', JSON.stringify({
      id: 'active-1', name: 'In progress', type: 'Strength',
      startedAt: Date.now(), completedAt: null, durationSeconds: 0, exercises: [],
    }));
  });

/** Starting a second workout while one runs shows a temporary notice. */
async function startAgain(page: Page) {
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByTestId('dashboard-workout-source-chooser').getByRole('button', { name: 'Blank workout' }).click();
  await expect(bar(page)).toBeVisible();
}

/** A failed plan write shows a notice that stays. */
async function failPlanSave(page: Page) {
  await page.getByRole('tab', { name: 'Plans' }).click();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === '@forge/plans-v1') {
        Storage.prototype.setItem = write;
        throw new Error('Storage full');
      }
      return write.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Create workout, routine, or plan' }).click();
  await page.getByTestId('plans-creation-popover').getByRole('button', { name: 'New workout plan' }).click();
  await expect(failure(page)).toBeVisible();
}

test('a temporary notice sits above the dock and leaves by itself', async ({ page }) => {
  await runningWorkout(page);
  await page.goto('/');
  await startAgain(page);
  await page.waitForTimeout(400); // the entrance rises into place
  const notice = (await bar(page).boundingBox())!;
  const dock = (await page.getByTestId('dashboard-dock-cylinder').boundingBox())!;
  expect(notice.y + notice.height).toBeLessThanOrEqual(dock.y);
  await expect(bar(page).getByRole('button')).toHaveCount(0);
  await page.waitForTimeout(3000);
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toBeHidden({ timeout: 6000 });
});

test('a swipe down closes a notice', async ({ page }) => {
  await runningWorkout(page);
  await page.goto('/');
  await startAgain(page);
  await page.waitForTimeout(300);
  const box = (await bar(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await expect(bar(page)).toBeHidden({ timeout: 2000 });
});

test('a notice that stays is covered by a temporary one and comes back', async ({ page }) => {
  await runningWorkout(page);
  await page.goto('/');
  await failPlanSave(page);
  await startAgain(page);
  await expect(failure(page)).toHaveCount(0);
  await expect(failure(page)).toBeVisible({ timeout: 10_000 });
  await expect(bar(page)).toHaveCount(0);
  await failure(page).getByRole('button', { name: 'Close' }).click();
  await expect(failure(page)).toHaveCount(0);
});

test('the notice shows over a sheet and stays when the sheet closes', async ({ page }) => {
  await page.goto('/');
  await failPlanSave(page);
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByTestId('dashboard-workout-source-chooser')).toBeVisible();
  await expect(sheet.getByTestId('plans-save-error')).toBeVisible();
  await expect(failure(page)).toHaveCount(1);
  // It sits above the sheet and hides none of its choices.
  await page.waitForTimeout(400);
  const over = (await failure(page).boundingBox())!;
  const chooser = (await page.getByTestId('dashboard-workout-source-chooser').boundingBox())!;
  expect(over.y + over.height).toBeLessThanOrEqual(chooser.y);
  // A tap on the bar's text reaches neither the backdrop nor the sheet.
  await failure(page).getByText('Plans not saved').click();
  await expect(sheet.getByTestId('dashboard-workout-source-chooser')).toBeVisible();
  // Beside the bar, the backdrop still closes the sheet.
  await page.mouse.click(8, 120);
  await expect(sheet).toHaveCount(0);
  await expect(failure(page)).toBeVisible();
});

test('a notice over a sheet retries the same export', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Backup & export' }).click();
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = () => {
      URL.createObjectURL = create;
      throw new Error('Storage full');
    };
  });
  await page.getByRole('button', { name: 'Export data', exact: true }).click();
  await page.getByRole('button', { name: 'Export selected data' }).click();
  const notice = page.getByRole('dialog').getByTestId('backup-export-notice');
  await expect(notice).toBeVisible();
  // Let the entrance finish before measuring.
  await page.waitForTimeout(300);
  const action = (await notice.boundingBox())!;
  const confirm = (await page.getByRole('button', { name: 'Export selected data' }).boundingBox())!;
  expect(action.y + action.height).toBeLessThanOrEqual(confirm.y);
  const download = page.waitForEvent('download');
  await notice.getByRole('button', { name: 'Try again' }).click();
  await download;
  await expect(page.getByTestId('backup-export-notice')).toHaveCount(0);
});
