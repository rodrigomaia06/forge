import { expect, test } from '@playwright/test';

test('a failed plans write shows an error and keeps state equal to storage', async ({ page }, info) => {
  await page.goto('/');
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
  const error = page.getByTestId('plans-save-error');
  await expect(error).toBeVisible();
  // Let the dialog entrance animation settle so the capture shows the final card.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `tests/results/screenshots/fix-28-plans-save-errors-save-error-${info.project.name}.png` });
  // Storage never received the plan, and state was rolled back to match.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('@forge/plans-v1') ?? '{"plans":[]}').plans.length)).toBe(0);
  await expect(page.getByText('New plan')).toHaveCount(0);

  // A later save works again and persists across reload.
  await page.getByTestId('plans-save-error').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Create workout, routine, or plan' }).click();
  await page.getByTestId('plans-creation-popover').getByRole('button', { name: 'New workout plan' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/plans-v1') ?? '{"plans":[]}').plans.length)).toBe(1);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans' }).click();
  await expect(page.getByText('New plan').first()).toBeVisible();
});

test('a write queued behind a failed one does not resurrect the failed change', async ({ page }) => {
  await page.goto('/');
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
  // Two commits in the same tick: the first write fails while the second is already queued.
  await page.getByRole('button', { name: 'Create workout, routine, or plan' }).click();
  const create = page.getByTestId('plans-creation-popover').getByRole('button', { name: 'New workout plan' });
  await create.evaluate((el) => { (el as HTMLElement).click(); (el as HTMLElement).click(); });
  await expect(page.getByTestId('plans-save-error')).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/plans-v1') ?? '{"plans":[]}').plans.length)).toBe(0);
  await expect(page.getByText('New plan')).toHaveCount(0);
});

const failNextPlansWrite = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === '@forge/plans-v1') {
        Storage.prototype.setItem = write;
        throw new Error('Storage full');
      }
      return write.call(this, key, value);
    };
  });
const storedPlans = (page: import('@playwright/test').Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('@forge/plans-v1') ?? '{"plans":[]}').plans.length);
const newPlan = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: 'Create workout, routine, or plan' }).click();
  await page.getByTestId('plans-creation-popover').getByRole('button', { name: 'New workout plan' }).click();
};

test('"Try again" saves the change that failed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans' }).click();
  await failNextPlansWrite(page);
  await newPlan(page);
  await page.getByTestId('plans-save-error').getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => storedPlans(page)).toBe(1);
  await expect(page.getByTestId('plans-save-error')).toHaveCount(0);
});

test('a newer change takes the old retry away', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans' }).click();
  await failNextPlansWrite(page);
  await newPlan(page);
  await expect(page.getByTestId('plans-save-error')).toBeVisible();
  await newPlan(page);
  await expect(page.getByTestId('plans-save-error')).toHaveCount(0);
  await expect.poll(() => storedPlans(page)).toBe(1);
});
