import { expect, test, type Page } from '@playwright/test';

/** A change shows before it is stored, and a write that fails takes back only that change. */

const KEY = '@forge/settings-preferences';
const SEED = {
  showRestTimer: true,
  keepRestTimerRunning: false,
  dailyMeasurementDefinitions: [{ id: 'weight', name: 'Bodyweight', unit: 'kg', icon: 'weight', color: '#4E78C8' }],
  dailyMeasurementEntries: [
    { id: 'm1', definitionId: 'weight', date: '2026-09-10', value: 80 },
    { id: 'm2', definitionId: 'weight', date: '2026-09-12', value: 79 },
  ],
};

const stored = (page: Page): Promise<any> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

async function openSettings(page: Page, screen: string) {
  await page.addInitScript(([key, seed]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(key as string, JSON.stringify(seed));
  }, [KEY, SEED] as const);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: screen, exact: true }).click();
}

/** The next settings write ends after `ms`, and fails when `fails`; the ones after it are normal. */
const delayNextWrite = (page: Page, ms: number, fails: boolean) =>
  page.evaluate(([target, wait, reject]) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name !== target) return write.call(this, name, value);
      Storage.prototype.setItem = write;
      // The storage wrapper resolves with what this returns, so a promise here makes a slow write.
      return new Promise((done, fail) => {
        setTimeout(() => {
          if (reject) return fail(new Error('QuotaExceededError'));
          write.call(this, name, value);
          done(undefined);
        }, wait);
      }) as unknown as void;
    };
  }, [KEY, ms, fails] as const);

const toggle = (page: Page, name: string) => page.getByRole('switch', { name, exact: true });
/** Where the thumb is drawn: the web build puts no checked state on these rows. */
const thumbX = (page: Page, id: string) =>
  page.getByTestId(`general-switch-${id}`).locator('> div').evaluate((thumb) => new DOMMatrix(getComputedStyle(thumb).transform).m41);
const isOn = (page: Page, id: string, on: boolean) => expect.poll(() => thumbX(page, id)).toBe(on ? 20 : 0);

test('a switch moves before its write ends, and goes back when the write fails', async ({ page }) => {
  await openSettings(page, 'General');
  const timer = toggle(page, 'Rest timer');
  await isOn(page, 'rest-timer', true);
  await delayNextWrite(page, 1500, true);
  await timer.click();
  await expect.poll(() => thumbX(page, 'rest-timer'), { timeout: 1000 }).toBe(0);
  expect((await stored(page)).showRestTimer).toBe(true);
  await isOn(page, 'rest-timer', true);
  await expect(page.getByTestId('settings-save-error')).toBeVisible();
  expect((await stored(page)).showRestTimer).toBe(true);
});

test('two quick changes both survive a reload, also after a failed write before them', async ({ page }) => {
  await openSettings(page, 'General');
  await delayNextWrite(page, 800, true);
  await toggle(page, 'Keep rest timer running').click();
  await page.getByRole('radio', { name: /Imperial/ }).click();
  await toggle(page, 'Rest timer').click();
  await expect.poll(async () => {
    const { units, showRestTimer, keepRestTimerRunning } = await stored(page);
    return { units, showRestTimer, keepRestTimerRunning };
  }).toEqual({ units: 'imperial', showRestTimer: false, keepRestTimerRunning: false });
  // The static server only serves the root.
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await isOn(page, 'rest-timer', false);
  await expect(page.getByText('lb', { exact: true })).toBeVisible();
});

test('a failed delete of a record keeps it through the delete made after it', async ({ page }) => {
  await openSettings(page, 'Measurements');
  await page.getByRole('button', { name: 'Edit measurements' }).click();
  const records = page.getByRole('button', { name: /^Delete .* record$/ });
  await expect(records).toHaveCount(2);
  await delayNextWrite(page, 1500, true);
  await records.first().dispatchEvent('click');
  await expect(records).toHaveCount(1, { timeout: 500 });
  expect((await stored(page)).dailyMeasurementEntries).toHaveLength(2);
  await records.first().dispatchEvent('click');
  await expect.poll(async () => (await stored(page)).dailyMeasurementEntries).toHaveLength(1);
  // The list shows the newest first: the failed delete was of the record of the 12th.
  expect((await stored(page)).dailyMeasurementEntries[0].id).toBe('m2');
  await expect(records).toHaveCount(1);
});
