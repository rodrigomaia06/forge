import { expect, test, type Page } from '@playwright/test';
import { exerciseCatalogById } from '../../../src/data/exerciseCatalog';
import { createExerciseSnapshot } from '../../../src/domain/exercises/exerciseSnapshot';

/** Rows of a live workout answer a delete, an add and a check at once. */

const bench = [...exerciseCatalogById.values()].find((item) => item.name === 'Barbell Bench Press')!;
const single = [...exerciseCatalogById.values()].find((item) => item.laterality === 'unilateral' && item.trackingType === 'weight-reps')!;
const exercise = (id: string, item = bench, sets = 3) => ({
  id,
  exerciseId: item.id,
  name: item.name,
  trackingType: item.trackingType,
  exerciseSnapshot: createExerciseSnapshot(item),
  sets: Array.from({ length: sets }, (_, index) => ({ id: `${id}-${index + 1}`, weight: '60', reps: String(index + 5), completed: false })),
});

async function openLive(page: Page, exercises: unknown[]) {
  await page.addInitScript((workout) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('@forge/active-workout', JSON.stringify(workout));
    // Records the lowest opacity each set row had from the moment it was in the page.
    const lowest: Record<string, number> = {};
    (window as any).__lowestOpacity = lowest;
    const watch = () => {
      for (const row of document.querySelectorAll('[data-testid^="set-row-"]')) {
        let opacity = 1;
        for (let node: Element | null = row; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
        const key = row.closest('[data-testid^="live-exercise"]')?.getAttribute('data-testid') ?? '';
        const id = `${key}${row.getAttribute('data-testid')}`;
        lowest[id] = Math.min(lowest[id] ?? 1, opacity);
      }
      requestAnimationFrame(watch);
    };
    new MutationObserver((_, observer) => {
      observer.disconnect();
      watch();
    }).observe(document, { childList: true, subtree: true });
  }, { id: 'live', name: 'Live', type: 'Strength', startedAt: Date.now(), exercises });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Workout', exact: true }).click();
  await expect(page.getByTestId('set-row-1').first()).toBeVisible();
}

const lowestOpacity = (page: Page) => page.evaluate(() => (window as any).__lowestOpacity as Record<string, number>);

/** Presses the set's swipe Delete and counts the rows two frames later. */
const deleteAndCount = (page: Page, set: number) =>
  page.getByRole('button', { name: `Delete set ${set}`, exact: true, includeHidden: true }).first().evaluate(async (button: HTMLElement) => {
    button.click();
    for (let frame = 0; frame < 2; frame += 1) await new Promise(requestAnimationFrame);
    return document.querySelectorAll('[data-testid^="set-row-"]').length;
  });

test('the sets that are already there do not fade in, an added one does', async ({ page }) => {
  await openLive(page, [exercise('a')]);
  expect(Object.values(await lowestOpacity(page))).toEqual([1, 1, 1]);
  await page.getByRole('button', { name: `Add set to ${bench.name}` }).click();
  await expect(page.getByTestId('set-row-4')).toBeVisible();
  await expect.poll(async () => (await lowestOpacity(page))['set-row-4']).toBeLessThan(1);
  await expect.poll(() => page.getByTestId('set-row-4').evaluate((row) => getComputedStyle(row.parentElement!).opacity)).toBe('1');
});

test('a deleted set leaves at once', async ({ page }) => {
  await openLive(page, [exercise('a')]);
  expect(await deleteAndCount(page, 1)).toBe(2);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('@forge/active-workout')!).exercises[0].sets.map((set: any) => set.id))).toEqual(['a-2', 'a-3']);
});

/** How much of the tick is still to draw, frame by frame after the press. */
const traceAfterPress = (page: Page, check: string) =>
  page.getByRole('checkbox', { name: check }).first().evaluate(async (button: HTMLElement) => {
    const path = () => button.querySelector('path[stroke-dasharray]') as SVGPathElement | null;
    const offset = () => (path() ? parseFloat(getComputedStyle(path()!).strokeDashoffset) : -1);
    const seen = [offset()];
    button.click();
    const start = performance.now();
    while (performance.now() - start < 500) {
      await new Promise(requestAnimationFrame);
      seen.push(offset());
    }
    return seen;
  });

test('the second side of a unilateral set draws its check, as a whole set does', async ({ page }) => {
  await openLive(page, [exercise('u', single, 1), exercise('a', bench, 1)]);
  const whole = await traceAfterPress(page, 'Complete set 1');
  expect(whole[0]).toBe(22);
  expect(whole.filter((value) => value > 0 && value < 22).length).toBeGreaterThan(0);
  expect(whole.at(-1)).toBe(0);

  await page.getByRole('checkbox', { name: 'Complete left side of set 1' }).click();
  const second = await traceAfterPress(page, 'Complete right side of set 1');
  expect(second[0]).toBe(22);
  expect(second.filter((value) => value > 0 && value < 22).length).toBeGreaterThan(0);
  expect(second.at(-1)).toBe(0);
});
