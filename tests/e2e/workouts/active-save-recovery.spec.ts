import { expect, test } from '@playwright/test';
import { addExerciseFromPicker } from '../support/workoutFlow';

test('a failed start and a failed draft edit can both be retried', async ({ page }, info) => {
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start workout', exact: true });
  await expect(start).toBeVisible();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === '@forge/active-workout' && value !== 'null') {
        Storage.prototype.setItem = write;
        throw new Error('Storage full');
      }
      return write.call(this, key, value);
    };
  });
  await start.click();
  await page.getByTestId('dashboard-workout-source-chooser')
    .getByRole('button', { name: 'Blank workout' })
    .click();
  const failure = page.getByTestId('start-workout-error');
  await expect(failure).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout') ?? 'null'))).toBeNull();
  if (info.project.use.isMobile) await failure.screenshot({ path: info.outputPath('start-save-error.png') });
  await failure.getByRole('button', { name: 'Try again' }).click();
  await expect(failure).toBeHidden();

  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await addExerciseFromPicker(page, 'barbell bench press', 'Bench Press, variation');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout') ?? 'null')?.exercises?.length)).toBe(1);

  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === '@forge/active-workout') {
        Storage.prototype.setItem = write;
        throw new Error('Storage full');
      }
      return write.call(this, key, value);
    };
  });
  const weight = page.getByRole('textbox', { name: /(?:kg|weight) for set 1/i });
  await weight.fill('42');
  const retry = page.getByRole('button', { name: 'Retry saving workout' });
  await expect(retry).toBeVisible();
  if (info.project.use.isMobile) await page.screenshot({ path: info.outputPath('draft-save-error.png') });
  await retry.click();
  await expect(retry).toBeHidden();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout') ?? 'null')?.exercises?.[0]?.sets?.[0]?.weight)).toBe('42');
});
