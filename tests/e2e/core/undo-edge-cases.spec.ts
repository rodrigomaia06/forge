import { expect, test, type Page } from '@playwright/test';

/** Undo beside slow or failed writes, double activations and unsaved edits: what was stored comes back. */

const MINUTE = 60_000;
const KEYS = {
  plans: '@forge/plans-v1',
  active: '@forge/active-workout',
  settings: '@forge/settings-preferences',
};
type Stored = Record<string, any>;
const exercise = (id: string) => ({
  id,
  exerciseId: 'barbell-bench-press',
  name: 'Barbell Bench Press',
  trackingType: 'weight-reps',
  sets: [{ id: `${id}-1`, weight: '60', reps: '8', completed: true }],
});
const routine = (id: string, name: string, planId?: string) => ({
  id, name, type: 'Strength', ...(planId ? { planId } : {}), exercises: [exercise(`${id}-a`)], createdAt: 5, updatedAt: 6,
});
const PLANS = {
  plans: [{ id: 'p1', name: 'Push plan', createdAt: 1, updatedAt: 2, routines: [routine('r1', 'Chest', 'p1'), routine('r2', 'Shoulders', 'p1')] }],
  standaloneRoutines: [routine('r4', 'Legs'), routine('r5', 'Core')],
};

async function open(page: Page, data: Stored) {
  await page.addInitScript((seed) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, JSON.stringify(value));
  }, data);
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Plans', exact: true })).toBeVisible();
}
const stored = (page: Page, key: string): Promise<any> =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)!), key);
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).last().click();
const undo = (page: Page) => page.getByTestId('undo-notice').getByRole('button', { name: 'Undo', exact: true });

/** The next write to `key` ends after `ms`, and fails when `fails`; the ones after it are normal. */
const delayNextWrite = (page: Page, key: string, ms: number, fails: boolean) =>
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
  }, [key, ms, fails] as const);

const plans = async (page: Page) => {
  await open(page, { [KEYS.plans]: PLANS });
  await page.getByRole('tab', { name: 'Plans', exact: true }).click();
  await page.getByRole('button', { name: 'Edit plans' }).click();
  return stored(page, KEYS.plans);
};

for (const [what, menu] of [['routine', 'Routine actions for Legs'], ['plan', 'Options for Push plan']])
  test(`a ${what} taken back while its delete fails is not deleted again by "Try again"`, async ({ page }) => {
    const before = await plans(page);
    await delayNextWrite(page, KEYS.plans, 2000, true);
    await press(page, menu);
    await press(page, 'Delete');
    await undo(page).click();
    await page.waitForTimeout(2600);
    expect(await stored(page, KEYS.plans)).toEqual(before);
    const failure = page.getByTestId('plans-save-error');
    if (await failure.count()) await failure.getByRole('button', { name: 'Try again' }).click();
    await page.waitForTimeout(800);
    expect(await stored(page, KEYS.plans)).toEqual(before);
  });

test('a restore tried again after storage could not be written or read is stored', async ({ page }) => {
  const before = await plans(page);
  await press(page, 'Routine actions for Legs');
  await press(page, 'Delete');
  await expect.poll(async () => (await stored(page, KEYS.plans)).standaloneRoutines.length).toBe(1);
  await page.evaluate((target) => {
    const { getItem, setItem } = Storage.prototype;
    (window as unknown as { heal: () => void }).heal = () => Object.assign(Storage.prototype, { getItem, setItem });
    const broken = (name: string) => { if (name === target) throw new Error('database is locked'); };
    Storage.prototype.getItem = function (name) { broken(name); return getItem.call(this, name); };
    Storage.prototype.setItem = function (name, value) { broken(name); setItem.call(this, name, value); };
  }, KEYS.plans);
  await undo(page).click();
  await expect(page.getByText('Could not restore Legs')).toBeVisible();
  await page.evaluate(() => (window as unknown as { heal: () => void }).heal());
  await press(page, 'Try again');
  await expect(page.getByText('Could not restore Legs')).toHaveCount(0);
  await expect.poll(() => stored(page, KEYS.plans)).toEqual(before);
});

test.describe('measurement record', () => {
  const entries = async (page: Page) => (await stored(page, KEYS.settings)).dailyMeasurementEntries;
  const record = (page: Page) => page.getByRole('button', { name: /^Delete .* record$/ }).first();
  test.beforeEach(async ({ page }) => {
    await open(page, {
      [KEYS.settings]: {
        dailyMeasurementDefinitions: [{ id: 'weight', name: 'Bodyweight', unit: 'kg', icon: 'weight', color: '#4E78C8' }],
        dailyMeasurementEntries: [
          { id: 'm1', definitionId: 'weight', date: '2026-09-10', value: 80 },
          { id: 'm2', definitionId: 'weight', date: '2026-09-12', value: 79 },
        ],
      },
    });
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    await press(page, 'Measurements');
    await press(page, 'Edit measurements');
  });

  test('Undo brings it back when Delete arrived twice', async ({ page }) => {
    const before = await entries(page);
    await record(page).evaluate((element: HTMLElement) => { element.click(); element.click(); });
    await expect.poll(async () => (await entries(page)).length).toBe(1);
    await page.waitForTimeout(300);
    await undo(page).click();
    await page.waitForTimeout(500);
    expect(await entries(page)).toEqual(before);
  });

  test('a second delete during a slow write takes the next record, and Undo returns that one', async ({ page }) => {
    const before = await entries(page);
    await delayNextWrite(page, KEYS.settings, 800, false);
    await record(page).dispatchEvent('click');
    // The first record is gone from the list before its write ends, so this is the other one.
    await page.waitForTimeout(200);
    await record(page).dispatchEvent('click');
    await expect.poll(async () => (await entries(page)).length).toBe(0);
    await page.waitForTimeout(300);
    await undo(page).click();
    // The list shows the newest first: the second delete was of the record of the 10th.
    await expect.poll(() => entries(page)).toEqual([before[0]]);
  });
});

test.describe('live workout', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, {
      [KEYS.active]: {
        id: 'live', name: 'Live push', type: 'Strength', note: '', startedAt: Date.now() - 45 * MINUTE, completedAt: null, exercises: [exercise('a')],
      },
    });
    await page.getByRole('tab', { name: 'Workout', exact: true }).click();
    await expect(page.getByTestId('active-workout-list')).toBeVisible();
  });

  test('Undo after a double tap on Reset start time gives back the real start', async ({ page }) => {
    const { startedAt } = await stored(page, KEYS.active);
    await press(page, 'Open workout duration');
    await page.getByRole('button', { name: 'Reset start time' }).last().dblclick({ delay: 60 });
    await expect.poll(async () => (await stored(page, KEYS.active)).startedAt).not.toBe(startedAt);
    await undo(page).click();
    await page.waitForTimeout(500);
    expect((await stored(page, KEYS.active)).startedAt).toBe(startedAt);
  });

  test('Undo after changing the tracking there and back leaves no extra exercise', async ({ page }) => {
    const track = async (mode: string) => {
      await press(page, 'More options for Barbell Bench Press');
      await press(page, 'Tracking');
      await page.getByRole('radio', { name: mode, exact: true }).click();
      await expect(page.getByRole('radio', { name: mode, exact: true })).toHaveCount(0);
    };
    await track('Weight + time');
    await track('Weight + reps');
    await undo(page).click();
    await page.waitForTimeout(500);
    expect((await stored(page, KEYS.active)).exercises.map((item: Stored) => [item.id, item.sets.length])).toEqual([['a', 1]]);
  });
});

test('Undo of a hidden workout type does not keep a name that was never saved', async ({ page }) => {
  await open(page, {
    [KEYS.active]: { id: 'live', name: 'Dance', type: 'Zumba', note: '', startedAt: Date.now(), completedAt: null, exercises: [] },
    [KEYS.settings]: { workoutTypes: [{ id: 'zumba', name: 'Zumba', color: '#F27D7D', icon: 'running', source: 'custom' }] },
  });
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await press(page, 'Workout types');
  await press(page, 'Zumba workout type');
  await page.getByRole('textbox').first().fill('Zumb');
  await press(page, 'Hide type');
  await undo(page).click();
  await expect(undo(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  const { workoutTypes } = await stored(page, KEYS.settings);
  expect(workoutTypes.find((item: Stored) => item.id === 'zumba').name).toBe('Zumba');
});
