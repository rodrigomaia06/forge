import { expect, test, type Locator, type Page } from '@playwright/test';
import { exerciseCatalogById } from '../../../src/data/exerciseCatalog';
import { createExerciseSnapshot } from '../../../src/domain/exercises/exerciseSnapshot';

// A body that changes height makes the sheet grow or shrink, never jump. The drag tab is at the
// top of every sheet, so its way is the way of the sheet's upper edge.
async function seed(page: Page): Promise<void> {
  const item = [...exerciseCatalogById.values()].find(({ name }) => name === 'Barbell Bench Press')!;
  await page.addInitScript(
    ({ exercise }) => {
      const now = Date.now();
      localStorage.setItem(
        '@forge/active-workout',
        JSON.stringify({ id: 'w', name: 'Push', type: 'Strength', startedAt: now, completedAt: null, exercises: [exercise] }),
      );
      localStorage.setItem(
        '@forge/plans-v1',
        JSON.stringify({
          plans: [],
          standaloneRoutines: Array.from({ length: 12 }, (_, index) => ({
            id: `r${index}`, name: `Long routine name ${index}`, type: 'Strength', exercises: [], createdAt: now, updatedAt: now,
          })),
        }),
      );
    },
    {
      exercise: {
        id: 'ex',
        exerciseId: item.id,
        name: item.name,
        exerciseSnapshot: createExerciseSnapshot(item),
        sets: [{ id: 's', weight: '1234.5', reps: '5', completed: true }],
      },
    },
  );
  await page.goto('/');
}

/** Every height the sheet has from the press until it has been still for a while. */
async function heights(page: Page, control: Locator): Promise<number[]> {
  // The entrance, and the presses before, are over.
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    const seen: number[] = ((window as any).seen = []);
    (window as any).eased = false;
    addEventListener('animationstart', ({ target }) => {
      const tab = document.querySelector('[data-testid="forge-sheet-drag-tab"]');
      if (tab && target !== tab && (target as Element).contains(tab)) (window as any).eased = true;
    });
    const read = () => {
      const tab = document.querySelector('[data-testid="forge-sheet-drag-tab"]');
      if (tab) seen.push(window.innerHeight - tab.getBoundingClientRect().top);
      requestAnimationFrame(read);
    };
    read();
  });
  await control.click();
  await page.waitForTimeout(600);
  return page.evaluate(() => (window as any).seen);
}

async function expectEased(page: Page, control: Locator): Promise<number> {
  const seen = await heights(page, control);
  const [from, to] = [seen[0], seen.at(-1)!];
  expect(Math.abs(to - from), 'the two views differ').toBeGreaterThan(20);
  const [low, high] = [Math.min(from, to), Math.max(from, to)];
  // A jump has no height between the two. A busy computer may draw none either, so the sheet's own
  // animation counts too.
  const between = seen.some((value) => value > low + 3 && value < high - 3);
  expect(between || (await page.evaluate(() => (window as any).eased))).toBe(true);
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(low - 1);
  expect(Math.max(...seen)).toBeLessThanOrEqual(high + 1);
  // It ends at the size its content has, without a scale or an offset left on it.
  const rest = await page.getByTestId('forge-sheet-drag-tab').evaluate((tab) => {
    let surface = tab.parentElement!;
    while (getComputedStyle(surface).overflow !== 'hidden') surface = surface.parentElement!;
    const box = surface.getBoundingClientRect();
    return { off: box.height - surface.offsetHeight, bottom: window.innerHeight - box.bottom };
  });
  expect(Math.abs(rest.off)).toBeLessThan(1);
  expect(Math.abs(rest.bottom)).toBeLessThan(1);
  return to;
}

test('Start workout grows into a section and shrinks back', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  const chooser = page.getByTestId('dashboard-workout-source-chooser');
  await expect(chooser).toBeVisible();
  await page.waitForTimeout(450);
  const first = (await chooser.boundingBox())!.height;
  await expectEased(page, chooser.getByRole('button', { name: /^Routines, / }));
  await expectEased(page, chooser.getByRole('button', { name: /^Back/ }));
  expect((await chooser.boundingBox())!.height).toBeCloseTo(first, 0);
});

test('the set details ease to the set types and back', async ({ page }) => {
  await seed(page);
  await page.getByLabel('Open details for set 1', { exact: true }).click();
  const sheet = page.getByTestId('set-details-sheet');
  await expectEased(page, sheet.getByRole('button', { name: 'Change set type', exact: true }));
  await expectEased(page, sheet.getByRole('button', { name: /^Back/ }));
});

test('the History filters ease between their views', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByTestId('history-header').getByRole('button', { name: 'Filter' }).click();
  const sheet = page.getByTestId('history-filter-sheet');
  await sheet.getByRole('button', { name: /^Edit Date range filter/ }).click();
  await expectEased(page, sheet.getByRole('radio', { name: 'Custom dates' }));
  await expectEased(page, sheet.getByRole('button', { name: 'Back to filters' }));
});

test('the exercise options return to exactly their height after a shorter and a taller view', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: /^More options for / }).click();
  const section = page.getByTestId('action-section-Explore');
  await expect(section).toBeVisible();
  await page.waitForTimeout(450);
  const tab = page.getByTestId('forge-sheet-drag-tab');
  const top = async () => (await tab.boundingBox())!.y;
  const first = await top();
  for (const view of [/note$/i, 'Tracking', 'Warm-up sets']) {
    await expectEased(page, page.getByRole('button', { name: view }).first());
    await expectEased(page, page.getByRole('button', { name: 'Back to exercise options' }));
    expect(await top()).toBeCloseTo(first, 0);
  }
});

test('the finish sheet eases for a choice and stays whole when a value is fixed', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const sheet = page.getByTestId('finish-workout-sheet');
  await expectEased(page, sheet.getByRole('radio', { name: 'Save as routine', exact: true }));
  const weight = sheet.getByTestId('unusual-values').getByLabel('kg for set 1');
  await weight.fill('50');
  await weight.blur();
  await page.waitForTimeout(450);
  await expect(weight).toHaveValue('50');
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0);
});

test('the catalogue filters end at the size of each view', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await page.getByRole('button', { name: 'Filters' }).click();
  const before = await heights(page, page.getByRole('button', { name: /^Edit Equipment filter/ }));
  const after = await heights(page, page.getByRole('button', { name: 'Back to filters' }));
  expect(after.at(-1)).toBeCloseTo(before[0], 0);
});

test('Reduce Motion gives the new height at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await page.getByLabel('Open details for set 1', { exact: true }).click();
  const seen = await heights(page, page.getByTestId('set-details-sheet').getByRole('button', { name: 'Change set type', exact: true }));
  expect(new Set(seen.map(Math.round)).size).toBe(2);
});
