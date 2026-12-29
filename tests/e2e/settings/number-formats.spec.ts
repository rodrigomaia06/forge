/** Numbers follow the language where they are shown or typed; what is stored does not (src/utils/numberFormat.ts). */
import { expect, test, type Page } from '@playwright/test';

const COMPLETED = '@forge/completed-workouts';
const ACTIVE = '@forge/active-workout';
const started = Date.now() - 24 * 3_600_000;

const workout = (name: string, completedAt: number | null, weight: string, kg: number) => ({
  id: name,
  name,
  type: 'Strength',
  note: '',
  startedAt: started,
  completedAt,
  exercises: [{
    id: 'bench',
    exerciseId: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    trackingType: 'weight-reps',
    sets: [{
      id: 'set', weight, reps: '8', completed: completedAt !== null,
      measurements: [{ id: 'set-w', kind: 'weight', unit: 'kg', value: kg }, { id: 'set-r', kind: 'reps', unit: 'count', value: 8 }],
    }],
  }],
});

async function seed(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((values) => {
    for (const [key, value] of Object.entries(values))
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }, entries);
  await page.goto('/');
}

const storedSet = (page: Page, key: string) => page.evaluate((name) => {
  const value = JSON.parse(localStorage.getItem(name) ?? 'null');
  return (Array.isArray(value) ? value[0] : value)?.exercises[0].sets[0];
}, key);

test('saving an imperial workout shows rounded pounds and keeps its kilograms', async ({ page }) => {
  await seed(page, {
    '@forge/settings-preferences': { units: 'imperial' },
    [COMPLETED]: [workout('Imperial', started + 3_600_000, '60', 60)],
  });
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByRole('button', { name: 'Open Imperial' }).click();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('button', { name: 'Edit workout' }).click();
  await expect(page.getByLabel(/^lb for set 1/)).toHaveValue('132.3');
  await page.getByLabel('Notes').fill('Edited note');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByTestId('history-header')).toBeVisible();
  const set = await storedSet(page, COMPLETED);
  expect(set.weight).toBe('60');
  expect(set.measurements[0].value).toBe(60);
});

test.describe('a language with a decimal comma', () => {
  test.use({ locale: 'pt-PT' });

  test('shows the comma, accepts both separators and stores a dot', async ({ page }) => {
    await seed(page, { [ACTIVE]: workout('Live', null, '62.5', 62.5) });
    const weight = page.getByTestId('set-row-1').locator('input').first();
    await expect(weight).toHaveValue('62,5');
    expect((await storedSet(page, ACTIVE)).weight).toBe('62.5');
    for (const typed of ['70,5', '70.5']) {
      await weight.fill(typed);
      await expect(weight).toHaveValue('70,5');
      await expect.poll(async () => (await storedSet(page, ACTIVE)).weight).toBe('70.5');
      expect((await storedSet(page, ACTIVE)).measurements.find((entry: { kind: string }) => entry.kind === 'weight').value).toBe(70.5);
    }
  });
});
