import { expect, test } from '@playwright/test';

const KEY = '@forge/completed-workouts';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const HOUR = 3_600_000;
const started = Date.now() - 24 * HOUR;
const manual = {
  id: 'manual-duration',
  name: 'Manual Run',
  type: 'Cardio',
  note: '',
  startedAt: started,
  completedAt: started + 3 * HOUR,
  durationSeconds: 2700,
  exercises: [],
};

async function seedAndEdit(page: import('@playwright/test').Page, workout: object): Promise<void> {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify([workout])]);
  await page.goto('/');
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByRole('button', { name: 'Open Manual Run' }).click();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('button', { name: 'Edit workout' }).click();
  await page.getByLabel('Notes').fill('Edited note');
}

const stored = (page: import('@playwright/test').Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]') as Array<{ note: string; durationSeconds?: number }>, KEY);

test('saving a note keeps the recorded duration', async ({ page }) => {
  await seedAndEdit(page, manual);
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByTestId('history-header')).toBeVisible();
  const [record] = await stored(page);
  expect(record.note).toBe('Edited note');
  expect(record.durationSeconds).toBe(2700);
});

test('an imported workout without duration can be saved', async ({ page }) => {
  const { durationSeconds: _d, ...imported } = { ...manual, completedAt: manual.startedAt };
  await seedAndEdit(page, imported);
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByTestId('history-header')).toBeVisible();
  expect((await stored(page))[0].note).toBe('Edited note');
});

test('a failed write shows an error and leaves the workout unchanged', async ({ page }, info) => {
  await seedAndEdit(page, manual);
  await page.evaluate((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new Error('quota');
      return set.call(this, name, value);
    };
  }, KEY);
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not save the workout. Try again.' })).toBeVisible();
  await expect(page.getByLabel('Workout name')).toBeVisible();
  await page.screenshot({ path: `tests/results/screenshots/fix-26-save-error-${info.project.name}.png` });
  expect((await stored(page))[0].note).toBe('');
});

test('an unusual value is reviewed in a sheet: Close keeps editing, the check saves', async ({ page }, info) => {
  const run = {
    ...manual,
    exercises: [{ id: 'e', name: 'Bench Press', sets: [{ id: 's', weight: '800', reps: '5', completed: true }] }],
  };
  await seedAndEdit(page, run);
  const save = page.getByRole('button', { name: 'Save workout' });
  await save.click();
  const sheet = page.getByTestId('save-values-sheet');
  const unusual = sheet.getByTestId('unusual-values');
  await expect(unusual).toContainText('Bench Press');
  await expect(unusual.getByLabel('Kg for set 1')).toHaveValue('800');
  await page.waitForTimeout(350);
  await page.screenshot({ path: info.outputPath('history-unusual.png') });
  await sheet.getByRole('button', { name: 'Close Save workout' }).last().click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByLabel('Workout name')).toBeVisible();
  expect((await stored(page))[0].note).toBe('');
  await save.click();
  await sheet.getByRole('button', { name: 'Save anyway', exact: true }).click();
  await expect(page.getByTestId('history-header')).toBeVisible();
  expect((await stored(page))[0].note).toBe('Edited note');
});

test('an unusual value fixed in the history sheet is the one saved', async ({ page }) => {
  const run = {
    ...manual,
    exercises: [{ id: 'e', name: 'Bench Press', sets: [{ id: 's', weight: '800', reps: '5', completed: true }] }],
  };
  await seedAndEdit(page, run);
  await page.getByRole('button', { name: 'Save workout' }).click();
  const sheet = page.getByTestId('save-values-sheet');
  await sheet.getByLabel('Kg for set 1').fill('80');
  await sheet.getByRole('button', { name: 'Save anyway', exact: true }).click();
  await expect(page.getByTestId('history-header')).toBeVisible();
  const [record] = (await stored(page)) as unknown as Array<{ exercises: Array<{ sets: Array<{ weight: string }> }> }>;
  expect(record.exercises[0].sets[0].weight).toBe('80');
});

test('double-tapping Save on a new historical workout creates one entry', async ({ page }) => {
  // The workout runs 17:00–19:00 today; pin the clock after it so the future-time guard accepts it.
  const evening = new Date();
  evening.setHours(21, 0, 0, 0);
  await page.clock.setFixedTime(evening);
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, '[]');
  }, KEY);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  const today = await page.evaluate(() => ({ day: new Date().getDate(), month: new Date().getMonth() }));
  await page.getByRole('button', { name: `${today.day} ${MONTHS[today.month]}, add workout`, exact: true }).click();
  await page.getByRole('button', { name: 'Blank workout', exact: true }).click();
  await page.getByLabel('Workout name').fill('Double Tap');
  await page.getByRole('button', { name: 'Select Start time' }).click();
  await page.getByTestId('history-start-picker').getByRole('radio', { name: 'Hours 17' }).click();
  await page.getByRole('button', { name: 'Save selected date and time' }).click();
  await page.getByRole('button', { name: 'Select End time' }).click();
  await page.getByTestId('history-end-picker').getByRole('radio', { name: 'Hours 19' }).click();
  await page.getByRole('button', { name: 'Save selected date and time' }).click();
  // Both layers dedupe by id, so count the writes: a second tap must not reach storage.
  await page.evaluate((key) => {
    const w = window as unknown as { __writes: number };
    w.__writes = 0;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) w.__writes += 1;
      return set.call(this, name, value);
    };
  }, KEY);
  await page.getByRole('button', { name: 'Save workout' }).evaluate((el) => { (el as HTMLElement).click(); (el as HTMLElement).click(); });
  await expect.poll(async () => (await stored(page)).length).toBe(1);
  await page.waitForTimeout(500);
  expect(await stored(page)).toHaveLength(1);
  expect(await page.evaluate(() => (window as unknown as { __writes: number }).__writes)).toBe(1);
});
