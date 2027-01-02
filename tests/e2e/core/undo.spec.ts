import { expect, test, type Locator, type Page } from '@playwright/test';
import { exerciseCatalogById } from '../../../src/data/exerciseCatalog';
import { defaultSettingsPreferences } from '../../../src/data/settingsDefaults';
import { createExerciseSnapshot } from '../../../src/domain/exercises/exerciseSnapshot';

/** Every delete and replacement acts at once, and Undo leaves the whole storage as it was. */

const HOUR = 3_600_000;
const START = new Date('2026-09-14T18:00:00').getTime();
const bench = [...exerciseCatalogById.values()].find((item) => item.name === 'Barbell Bench Press')!;
const set = (id: string, extra = {}) => ({ id, weight: '60', reps: '8', completed: true, ...extra });
const exercise = (id: string, extra = {}) => ({
  id,
  exerciseId: bench.id,
  name: bench.name,
  trackingType: bench.trackingType,
  exerciseSnapshot: createExerciseSnapshot(bench),
  note: 'Slow on the way down',
  supersetId: 'pair',
  attributes: [{ label: 'Bench', value: 'Flat', icon: 'weight' }],
  sets: [set(`${id}-1`, { comment: 'Good' }), set(`${id}-2`, { completed: false, tag: 'drop-set' })],
  ...extra,
});
const mine = (id: string) => exercise(id, { exerciseId: 'custom-a', name: 'Zed Row', exerciseSnapshot: undefined });
const routine = (id: string, name: string, planId?: string) => ({
  id, name, type: 'Strength', ...(planId ? { planId } : {}), notes: 'Warm up first', exercises: [exercise(`${id}-a`), exercise(`${id}-b`)], createdAt: 5, updatedAt: 6,
});
const workout = (id: string, name: string, startedAt: number, extra = {}) => ({
  id, name, type: 'Strength', routineId: 'r2', startedAt, completedAt: startedAt + HOUR, durationSeconds: 3600, note: 'Felt strong', exercises: [exercise(`${id}-a`)], ...extra,
});
const custom = (id: string, name: string) => ({
  id, name, group: name, equipment: 'Barbell', equipmentIds: ['Barbell'], primaryEquipment: 'Barbell', category: 'Back', primaryMuscle: 'Lats', secondaryMuscles: ['Biceps'], aliases: [], searchTerms: [], workoutTypeIds: ['strength'], restSeconds: 75,
});

const KEYS = {
  plans: '@forge/plans-v1',
  history: '@forge/completed-workouts',
  active: '@forge/active-workout',
  custom: '@forge/custom-exercises',
  settings: '@forge/settings-preferences',
};
const seedData = {
  [KEYS.plans]: {
    plans: [
      { id: 'p1', name: 'Push plan', createdAt: 1, updatedAt: 2, routines: [routine('r1', 'Chest', 'p1'), routine('r2', 'Shoulders', 'p1'), routine('r3', 'Triceps', 'p1')] },
      { id: 'p2', name: 'Pull plan', createdAt: 1, updatedAt: 2, routines: [] },
    ],
    standaloneRoutines: [routine('r4', 'Legs'), routine('r5', 'Core')],
  },
  [KEYS.history]: [
    workout('w1', 'Morning push', START),
    workout('w2', 'Evening push', START - 24 * HOUR),
    workout('w3', 'Row day', START - 48 * HOUR, { exercises: [mine('w3-a')] }),
  ],
  [KEYS.custom]: [custom('custom-a', 'Zed Row'), custom('custom-b', 'Zed Curl'), custom('custom-c', 'Zed Press')],
  [KEYS.settings]: {
    logsEnabled: true,
    dailyMeasurementDefinitions: [
      { id: 'weight', name: 'Bodyweight', unit: 'kg', icon: 'weight', color: '#4E78C8' },
      { id: 'waist', name: 'Waist', unit: 'cm', icon: 'measure', color: '#F27D7D' },
    ],
    dailyMeasurementEntries: [
      { id: 'm1', definitionId: 'weight', date: '2026-09-10', value: 80 },
      { id: 'm2', definitionId: 'waist', date: '2026-09-10', value: 90 },
      { id: 'm3', definitionId: 'weight', date: '2026-09-12', value: 79 },
    ],
  },
};
const liveWorkout = {
  ...workout('live', 'Live push', START), completedAt: null, durationSeconds: undefined,
  exercises: [exercise('a'), exercise('b', { ...mine('b') }), exercise('c', { ...mine('c'), name: 'Zed Curl', exerciseId: 'custom-b' })],
};

async function open(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript((data) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
  }, { ...seedData, ...extra });
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Plans', exact: true })).toBeVisible();
}
const dump = (page: Page) =>
  page.evaluate(() => {
    const stored = Object.fromEntries(
      Object.keys(localStorage).sort().map((key) => [key, JSON.parse(localStorage.getItem(key)!)]),
    );
    // The log names no record and can gain an event at any moment.
    delete stored['@forge/diagnostics-v1'];
    return stored;
  });
const bar = (page: Page) => page.getByTestId('undo-notice');
const undo = (page: Page) => bar(page).getByRole('button', { name: 'Undo', exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).last().click();
/** WebKit never reports the button that a swipe reveals as stable. */
const pressRevealed = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).last().dispatchEvent('click');

/** The app's first write fills in settings that the seed leaves out; what the seed has must survive it. */
async function firstRoundTrip(page: Page, remove: () => Promise<unknown>) {
  const before = await dump(page);
  await remove();
  await undo(page).click();
  await expect.poll(() => dump(page)).toMatchObject(before);
}

/** Runs a delete, checks that it is stored, then that Undo gives back everything. */
async function roundTrip(page: Page, text: string, remove: () => Promise<unknown>, between?: () => Promise<unknown>) {
  const before = await dump(page);
  await remove();
  await expect(bar(page)).toContainText(text);
  await expect.poll(() => dump(page)).not.toEqual(before);
  const without = await dump(page);
  await between?.();
  await undo(page).click();
  await expect.poll(() => dump(page)).toEqual(before);
  await expect(bar(page)).toHaveCount(0);
  return without;
}

test.describe('plans and routines', () => {
  const options = async (page: Page, name: string, action: string) => {
    await press(page, name);
    await press(page, action);
  };

  test('a routine, from its menu, its swipe and its editor', async ({ page }) => {
    await open(page);
    await tab(page, 'Plans');
    await page.getByRole('button', { name: 'Edit plans' }).click();
    const without = await roundTrip(page, 'Legs deleted', () => options(page, 'Routine actions for Legs', 'Delete'));
    expect(JSON.stringify(without)).not.toContain('"Legs"');
    await roundTrip(page, 'Shoulders deleted', () => pressRevealed(page, 'Delete Shoulders'));
    await page.getByRole('button', { name: 'Done editing plans' }).click();
    await roundTrip(page, 'Shoulders deleted', async () => {
      await options(page, 'Routine actions for Shoulders', 'Edit');
      await options(page, 'Routine options', 'Delete routine');
    });
    await expect(page.getByRole('button', { name: 'Routine actions for Shoulders' })).toBeVisible();
  });

  test('a plan, also after leaving the screen', async ({ page }) => {
    await open(page);
    await tab(page, 'Plans');
    const without = await roundTrip(
      page,
      'Push plan deleted',
      () => options(page, 'Options for Push plan', 'Delete'),
      () => tab(page, 'History'),
    );
    expect(without[KEYS.plans].standaloneRoutines).toHaveLength(5);
  });

  test('a second delete ends the first Undo, and a reload keeps what was deleted', async ({ page }) => {
    await open(page);
    await tab(page, 'Plans');
    await page.getByRole('button', { name: 'Edit plans' }).click();
    await options(page, 'Routine actions for Legs', 'Delete');
    await expect(bar(page)).toContainText('Legs deleted');
    await options(page, 'Routine actions for Core', 'Delete');
    await expect(bar(page)).toContainText('Core deleted');
    // Two taps in the same frame restore once.
    await undo(page).evaluate((element: HTMLElement) => { element.click(); element.click(); });
    await expect.poll(async () => (await dump(page))[KEYS.plans].standaloneRoutines.map((item: { name: string }) => item.name)).toEqual(['Core']);
    await options(page, 'Routine actions for Core', 'Delete');
    await expect(bar(page)).toContainText('Core deleted');
    await page.goto('/');
    await tab(page, 'Plans');
    await expect(page.getByRole('button', { name: 'Routine actions for Chest' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Routine actions for Core' })).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
  });

  test('a routine edited since its plan was deleted keeps the edit and its place', async ({ page }) => {
    await open(page);
    await tab(page, 'Plans');
    await options(page, 'Options for Push plan', 'Delete');
    await options(page, 'Routine actions for Chest', 'Edit');
    const name = page.getByLabel('Routine name');
    await name.press('End');
    await name.pressSequentially(' day');
    await expect(name).toHaveValue('Chest day');
    await press(page, 'Save routine');
    await press(page, 'Update routine');
    await expect.poll(async () => JSON.stringify(await dump(page))).toContain('"Chest day"');
    await undo(page).click();
    await expect.poll(async () => {
      const [plan] = (await dump(page))[KEYS.plans].plans;
      return [plan.name, plan.routines.map((item: { name: string; planId: string }) => [item.name, item.planId])];
    }).toEqual(['Push plan', [['Chest day', 'p1'], ['Shoulders', 'p1'], ['Triceps', 'p1']]]);
  });
});

test.describe('custom exercises', () => {
  test('from the list and from its page, also when a workout uses it', async ({ page }) => {
    await open(page);
    await tab(page, 'Settings');
    await press(page, 'Exercises');
    await press(page, /^Custom exercises/);
    const without = await roundTrip(page, 'Zed Curl deleted', () => pressRevealed(page, 'Delete Zed Curl'));
    expect(without[KEYS.custom]).toHaveLength(2);
    await roundTrip(page, 'Your workouts and routines keep it', async () => {
      await press(page, 'Open Zed Row');
      await press(page, 'Exercise options');
      await press(page, 'Delete exercise');
    });
    await expect(page.getByRole('button', { name: 'Open Zed Row' })).toBeVisible();
  });
});

test.describe('settings', () => {
  const measurements = async (page: Page) => {
    await open(page);
    await tab(page, 'Settings');
    await press(page, 'Measurements');
    await press(page, 'Edit measurements');
  };

  test('a measure with its records', async ({ page }) => {
    await measurements(page);
    await firstRoundTrip(page, () => press(page, 'Delete Waist'));
    const without = await roundTrip(page, 'Waist deleted', () => press(page, 'Delete Waist'));
    expect(without[KEYS.settings].dailyMeasurementEntries).toHaveLength(2);
    await roundTrip(page, '2 records deleted with it', () => press(page, 'Delete Bodyweight'));
  });

  test('one record of a measure', async ({ page }) => {
    await measurements(page);
    const remove = page.getByRole('button', { name: /^Delete .* record$/ }).first();
    await firstRoundTrip(page, () => remove.dispatchEvent('click'));
    await roundTrip(page, 'Bodyweight, ', () => remove.dispatchEvent('click'));
  });

  for (const from of ['the list', 'its page'])
    test(`a workout type hidden or deleted from ${from}`, async ({ page }) => {
      await open(page, {
        [KEYS.history]: [workout('w1', 'Dance', START, { type: 'Zumba' })],
        [KEYS.settings]: {
          ...seedData[KEYS.settings],
          workoutTypes: [
            ...defaultSettingsPreferences.workoutTypes,
            { id: 'yin', name: 'Yin', color: '#B78AF0', icon: 'yoga', source: 'custom' },
            { id: 'zumba', name: 'Zumba', color: '#F27D7D', icon: 'running', source: 'custom' },
          ],
        },
      });
      await tab(page, 'Settings');
      await press(page, 'Workout types');
      const remove = (name: string, listAction: string, pageAction: string) => async () => {
        if (from === 'the list') return pressRevealed(page, `${listAction} ${name}`);
        await page.getByRole('button', { name: `${name} workout type`, exact: true }).click();
        await press(page, pageAction);
      };
      await firstRoundTrip(page, remove('Yin', 'Delete', 'Delete type'));
      const without = await roundTrip(page, 'Yin deleted', remove('Yin', 'Delete', 'Delete type'));
      expect(JSON.stringify(without[KEYS.settings])).not.toContain('Yin');
      await roundTrip(page, 'Zumba hidden', remove('Zumba', 'Hide', 'Hide type'));
    });
});

test('a long name is cut and "deleted" and Undo stay on the bar', async ({ page }) => {
  const name = 'A very long routine name that somebody typed for the whole training block of autumn';
  await open(page, { [KEYS.plans]: { plans: [], standaloneRoutines: [routine('long', name)] } });
  await tab(page, 'Plans');
  await page.getByRole('button', { name: 'Edit plans' }).click();
  await press(page, `Routine actions for ${name}`);
  await press(page, 'Delete');
  const text = bar(page).getByText(/… deleted$/);
  await expect(text).toBeVisible();
  const clipped = (locator: Locator) => locator.evaluate((node) => node.scrollHeight > node.clientHeight + 1);
  expect(await clipped(text)).toBe(false);
  await expect(undo(page)).toBeInViewport();
});
