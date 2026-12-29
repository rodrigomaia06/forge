import { expect, test, type Page } from '@playwright/test';

type Exercise = { name: string; row: string; group?: string };

/** Catalogue exercises with a packed animation, by the label of their library row and its group. */
const animated: Exercise[] = [
  { name: 'Barbell Bench Press', group: 'Bench Press', row: 'Flat' },
  { name: 'Barbell Back Squat', group: 'Back Squat', row: 'High Bar' },
  { name: 'Lat Pulldown', group: 'Lat Pulldown', row: 'Lat Pulldown' },
  { name: 'Leg Press', group: 'Leg Press', row: '45 Degree' },
  { name: 'Dumbbell Lateral Raise', row: 'Lateral Raise' },
];
const [, squat] = animated;

async function openExercise(page: Page, { name, group, row }: Exercise, appearance = 'light') {
  await page.addInitScript((value) => {
    localStorage.setItem('@forge/settings-preferences', JSON.stringify({ appearance: value }));
  }, appearance);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Exercises', exact: true }).click();
  await page.getByRole('button', { name: /^All exercises, \d+ exercises$/ }).click();
  await expect(page.getByTestId('exercise-browser-loading')).toHaveCount(0);
  await page.getByLabel('Search exercises', { exact: true }).fill(name);
  if (group) await page.getByRole('button', { name: new RegExp(`^${group} & \\d+ variations$`) }).click();
  await page.getByRole('button', { name: `Open ${row}`, exact: true }).first().click();
  return page.getByTestId('exercise-info-screen');
}

const settle = (page: Page) => page.waitForTimeout(400);

for (const appearance of ['light', 'dark']) {
  for (const exercise of animated) {
    test(`${exercise.name} moves in 3D at the top of its info page (${appearance})`, async ({ page }, info) => {
      const screen = await openExercise(page, exercise, appearance);
      const stage = screen.getByTestId('exercise-stage');
      await expect(stage.getByRole('button', { name: 'Pause animation' })).toBeVisible({ timeout: 15000 });
      await expect(screen.getByTestId('exercise-muscle-figures')).toHaveCount(0);
      await settle(page);
      await page.screenshot({ path: info.outputPath(`${appearance}-${exercise.name}.png`) });
    });
  }
}

test('the animation pauses, turns with a sideways drag, and leaves vertical drags to the page', async ({ page }) => {
  const screen = await openExercise(page, squat);
  const stage = screen.getByTestId('exercise-stage');
  const canvas = stage.locator('canvas');
  await expect(stage.getByRole('button', { name: 'Pause animation' })).toBeVisible({ timeout: 15000 });
  const moving = await canvas.screenshot();
  await settle(page);
  expect((await canvas.screenshot()).equals(moving)).toBe(false);

  await stage.getByRole('button', { name: 'Pause animation' }).click();
  await expect(stage.getByRole('button', { name: 'Play animation' })).toBeVisible();
  await page.mouse.move(5, 5);
  await settle(page);
  const paused = await canvas.screenshot();
  await settle(page);
  expect((await canvas.screenshot()).equals(paused)).toBe(true);

  const hint = stage.getByText('Drag to turn', { exact: true });
  await expect(hint).toHaveCSS('opacity', '1');
  const box = (await canvas.boundingBox())!;
  const drag = async (dx: number, dy: number) => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 5 });
    await page.mouse.up();
    await settle(page);
  };
  await drag(0, 60);
  expect((await canvas.screenshot()).equals(paused)).toBe(true);
  await expect(hint).toHaveCSS('opacity', '1');
  await drag(90, 0);
  expect((await canvas.screenshot()).equals(paused)).toBe(false);
  await expect(hint).toHaveCSS('opacity', '0');
  await expect(canvas).toHaveCSS('touch-action', 'pan-y');
});

test('an exercise without an animation shows its muscles on the figures', async ({ page }, info) => {
  const screen = await openExercise(page, { name: 'Ab Wheel Rollout', group: 'Ab Wheel Rollout', row: 'Kneeling' });
  await expect(screen.getByTestId('exercise-muscle-figures')).toBeVisible();
  await expect(screen.getByTestId('exercise-animation')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('figures.png') });
});

test('the figures replace an animation that cannot be drawn', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  const screen = await openExercise(page, squat);
  await expect(screen.getByTestId('exercise-muscle-figures')).toBeVisible();
  await expect(screen.getByTestId('exercise-animation')).toHaveCount(0);
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('the animation waits for Play', async ({ page }) => {
    const screen = await openExercise(page, squat);
    await expect(screen.getByRole('button', { name: 'Play animation' })).toBeVisible({ timeout: 15000 });
  });
});
