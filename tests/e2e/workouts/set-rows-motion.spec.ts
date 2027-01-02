import { expect, test, type Locator, type Page } from '@playwright/test';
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

/** The element's top before the press, at steps through the glide (paused, so load cannot skip it) and after. */
async function topsAfter(page: Page, moving: Locator, press: Locator): Promise<number[]> {
  const row = (await moving.elementHandle())!;
  const button = (await press.elementHandle())!;
  return page.evaluate(async ([element, target]) => {
    const top = () => Math.round((element as Element).getBoundingClientRect().top * 10) / 10;
    const frame = () => new Promise(requestAnimationFrame);
    const seen = [top()];
    (target as HTMLElement).click();
    // The glide is the only CSS animation; other motion is driven by script. A list that keeps its own
    // copy of the rows starts it a commit later, so look for a few frames.
    let glides: Animation[] = [];
    for (let tries = 0; tries < 10 && !glides.length; tries += 1) {
      await frame();
      glides = document.getAnimations().filter((animation) => animation instanceof CSSAnimation);
      for (const animation of glides) animation.pause();
    }
    for (const time of glides.length ? [30, 60, 90, 120] : []) {
      for (const animation of glides) animation.currentTime = time;
      seen.push(top());
    }
    for (const animation of glides) animation.finish();
    await frame();
    await frame();
    seen.push(top());
    return seen;
  }, [row, button] as const);
}

// Web also scales a card that changes size, so a row can start a little past its old place: what holds
// on both is that it ends somewhere else and gets there step by step.
function expectGlide(tops: number[]) {
  const [from, to] = [tops[0], tops.at(-1)!];
  expect(Math.abs(to - from), tops.join(' ')).toBeGreaterThan(20);
  const left = tops.slice(1).map((top) => Math.abs(top - to));
  expect(left.filter((distance) => distance > 1).length, tops.join(' ')).toBeGreaterThan(2);
  expect(left, tops.join(' ')).toEqual([...left].sort((a, b) => b - a));
}

const deleteSet = (page: Page, set: number) =>
  page.getByRole('button', { name: `Delete set ${set}`, exact: true, includeHidden: true });
const two = () => [exercise('a'), exercise('b', bench, 2)];

test('the rows and cards below a deleted or added set glide to their place', async ({ page }) => {
  await openLive(page, two());
  const third = page.getByTestId('set-row-3').first();
  const nextCard = page.getByTestId('set-row-1').nth(1);
  const addExercise = page.getByRole('button', { name: 'Add exercise', exact: true });
  expectGlide(await topsAfter(page, third, deleteSet(page, 1).first()));
  expectGlide(await topsAfter(page, nextCard, deleteSet(page, 1).first()));
  expectGlide(await topsAfter(page, addExercise, page.getByRole('button', { name: `Add set to ${bench.name}` }).first()));
});

test('a removed exercise comes back in its place with Undo', async ({ page }) => {
  await openLive(page, two());
  const card = page.getByRole('button', { name: `Delete ${bench.name}`, exact: true, includeHidden: true }).first();
  const second = page.getByRole('button', { name: `More options for ${bench.name}`, exact: true }).nth(1);
  const before = (await second.boundingBox())!.y;
  expectGlide(await topsAfter(page, second, card));
  await page.getByTestId('undo-notice').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('set-row-1')).toHaveCount(2);
  await expect.poll(async () => (await second.boundingBox())!.y).toBe(before);
  expect((await page.getByTestId('set-row-3').boundingBox())!.y).toBeLessThan(before);
});

test('Reduce Motion puts the rows in their place at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLive(page, two());
  const tops = await topsAfter(page, page.getByTestId('set-row-3').first(), deleteSet(page, 1).first());
  expect(new Set(tops).size).toBe(2);
});

test('plan rows below a deleted routine glide up', async ({ page }) => {
  const routine = (id: string, name: string) => ({ id, name, type: 'Strength', exercises: [], createdAt: 1, updatedAt: 1 });
  await page.addInitScript((plans) => localStorage.setItem('@forge/plans-v1', JSON.stringify(plans)), {
    plans: [{ id: 'p', name: 'Push plan', createdAt: 1, updatedAt: 1, routines: [routine('r3', 'Triceps')] }],
    standaloneRoutines: [routine('r1', 'Legs'), routine('r2', 'Core')],
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans', exact: true }).click();
  await page.getByRole('button', { name: 'Edit plans' }).click();
  await page.waitForTimeout(250);
  const remove = page.getByRole('button', { name: 'Delete Legs', exact: true, includeHidden: true });
  const core = page.getByTestId('routine-row-r2');
  const plan = page.getByTestId('plan-card-p');
  const before = (await plan.boundingBox())!.y;
  expectGlide(await topsAfter(page, core, remove));
  expect((await plan.boundingBox())!.y).toBeLessThan(before);
});

test('deleting and adding a set further down does not scroll the list', async ({ page }) => {
  await openLive(page, ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => exercise(id)));
  const list = page.getByTestId('active-workout-list');
  await list.evaluate((element) => { element.scrollTop = 300; });
  await deleteSet(page, 1).nth(2).evaluate((button: HTMLElement) => button.click());
  await expect(page.getByTestId('set-row-3')).toHaveCount(5);
  await page.getByRole('button', { name: `Add set to ${bench.name}` }).nth(2).evaluate((button: HTMLElement) => button.click());
  await expect(page.getByTestId('set-row-3')).toHaveCount(6);
  expect(await list.evaluate((element) => element.scrollTop)).toBe(300);
});

test('library groups below an opened group glide down', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Exercises' }).click();
  await page.getByRole('button', { name: /^All exercises, / }).click();
  const groups = page.getByRole('button', { name: / & \d+ variations$/ });
  expectGlide(await topsAfter(page, groups.nth(1), groups.nth(0)));
});
