import { expect, test, type Locator, type Page } from '@playwright/test';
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
  await page.getByRole('button', { name: /^More options for / }).click();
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

const tabCentre = async (page: Page) => {
  const tab = (await page.getByTestId('forge-sheet-drag-tab').boundingBox())!;
  return { x: tab.x + tab.width / 2, y: tab.y + tab.height / 2 };
};
const grab = async (page: Page, at?: { x: number; y: number }) => {
  at ??= await tabCentre(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  return at;
};
const flick = async (page: Page, from?: { x: number; y: number }) => {
  const at = await grab(page, from);
  // Enough samples for the recogniser to know the speed; the way alone would not close a sheet.
  for (let step = 1; step <= 14; step += 1) await page.mouse.move(at.x, at.y + step * 10);
  await page.mouse.up();
};
const top = async (sheet: Locator) => (await sheet.boundingBox())!.y;
const openChooser = async (page: Page): Promise<Locator> => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start workout' }).click();
  const chooser = page.getByTestId('dashboard-workout-source-chooser');
  await expect(chooser).toBeVisible();
  return chooser;
};

test('the sheet follows a slow drag with its backdrop, comes back, and a flick closes it', async ({ page }) => {
  const chooser = await openChooser(page);
  await page.waitForTimeout(400);
  const rest = await top(chooser);
  const dim = () =>
    page.evaluate(() => {
      const fills = [...document.querySelectorAll<HTMLElement>('div')].filter(
        (element) => getComputedStyle(element).backgroundColor === 'rgba(23, 25, 28, 0.24)',
      );
      return Number(getComputedStyle(fills.at(-1)!).opacity);
    });
  expect(await dim()).toBe(1);
  const at = await grab(page);
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(at.x, at.y + step * 8);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await top(chooser)) - rest).toBeGreaterThan(60);
  expect(await dim()).toBeLessThan(0.95);
  // A rest under the finger leaves no speed to throw the sheet with.
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await top(chooser)) - rest)).toBe(0);
  await expect.poll(dim).toBe(1);
  await flick(page);
  await expect(chooser).toHaveCount(0);
  await page.getByRole('tab', { name: 'History' }).click({ timeout: 2000 });
  await expect(page.getByRole('tab', { name: 'History', selected: true })).toBeVisible();
});

test('a flick while the sheet still opens closes it', async ({ page }) => {
  const chooser = await openChooser(page);
  await page.waitForTimeout(400);
  const at = await tabCentre(page);
  await flick(page);
  await expect(chooser).toHaveCount(0);
  await page.getByRole('button', { name: 'Start workout' }).click({ timeout: 2000 });
  // The tab reaches the finger before the 300 ms of the entrance end.
  await expect.poll(async () => (await tabCentre(page)).y - at.y, { intervals: [0] }).toBeLessThan(10);
  await flick(page, at);
  await expect(chooser).toHaveCount(0);
  await page.getByRole('button', { name: 'Start workout' }).click({ timeout: 2000 });
  await expect(chooser).toBeVisible();
});

test('a flick on unsaved edits asks first, and the sheet stays whole with the edit', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans' }).click();
  await page.getByRole('button', { name: 'Create workout, routine, or plan' }).click();
  await page.getByTestId('plans-creation-popover').getByRole('button', { name: 'New workout plan' }).click();
  await page.getByRole('button', { name: 'Options for New plan' }).click();
  await page.getByTestId('plans-plan-options-sheet').getByRole('button', { name: 'Edit plan' }).click();
  const sheet = page.getByTestId('forge-sheet-drag-tab');
  const name = page.getByLabel('Plan description');
  await name.fill('Spring block');
  await name.blur();
  await page.waitForTimeout(400);
  const rest = await top(sheet);
  await flick(page);
  const question = page.getByTestId('discard-sheet-confirmation');
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(question).toHaveCount(0);
  await expect.poll(async () => Math.round((await top(sheet)) - rest)).toBe(0);
  await expect(name).toHaveValue('Spring block');
  await flick(page);
  await question.getByRole('button', { name: 'Discard changes' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Options for New plan' })).toBeVisible();
});
