import { expect, test, type Locator, type Page } from '@playwright/test';

type Exercise = { name: string; row: string; group?: string };

/** Some catalogue exercises with a packed animation, by the label of their library row and its group. */
const animated: Exercise[] = [
  { name: 'Barbell Bench Press', group: 'Bench Press', row: 'Flat' },
  { name: 'Barbell Back Squat', group: 'Back Squat', row: 'High Bar' },
  { name: 'Lat Pulldown', group: 'Lat Pulldown', row: 'Lat Pulldown' },
  { name: 'Leg Press', group: 'Leg Press', row: '45 Degree' },
  { name: 'Dumbbell Lateral Raise', row: 'Lateral Raise' },
];
const [, squat, pulldown] = animated;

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

/** The largest difference of each colour, between the card and a line this far (in shares) from the sides and the top. */
const pixels = (page: Page, shot: Buffer, inset: number) =>
  page.evaluate(
    async ([data, share]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const [x, y] = [Math.round(image.width * share), Math.round(image.height * share)];
      const [width, height] = [image.width - 2 * x, image.height - 2 * y];
      const card = context.getImageData(Math.round(image.width / 4), 3, 1, 1).data;
      const lines = [[x, y, 1, height], [x + width, y, 1, height], [x, y, width, 1]] as const;
      const most = [0, 0, 0];
      for (const line of lines) {
        context.getImageData(line[0], line[1], line[2], line[3]).data.forEach((value, i) => {
          if (i % 4 < 3) most[i % 4] = Math.max(most[i % 4], Math.abs(value - card[i % 4]));
        });
      }
      return most;
    },
    [shot.toString('base64'), inset] as const,
  );

/** Waits until the live animation has taken the place of the still picture. */
const live = (stage: Locator) =>
  expect(stage.getByTestId('exercise-canvas')).toHaveCSS('opacity', '1', { timeout: 15000 });

for (const appearance of ['light', 'dark']) {
  for (const exercise of animated) {
    test(`${exercise.name} moves in 3D at the top of its info page (${appearance})`, async ({ page }, info) => {
      const screen = await openExercise(page, exercise, appearance);
      const stage = screen.getByTestId('exercise-stage');
      await live(stage);
      await expect(stage.getByRole('button', { name: 'Pause animation' })).toBeVisible();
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
  await live(stage);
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

test('a turned body stays whole in the card', async ({ page }, info) => {
  const screen = await openExercise(page, squat, 'dark');
  const canvas = screen.getByTestId('exercise-stage').locator('canvas');
  await live(screen);
  await screen.getByRole('button', { name: 'Pause animation' }).click();
  const box = (await canvas.boundingBox())!;
  for (let turn = 0; turn < 4; turn++) {
    await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 4 + 70, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await settle(page);
    const shot = await canvas.screenshot({ path: info.outputPath(`turned-${turn}.png`) });
    // The barbell and the body leave the sides and the top of the picture empty.
    const [red, green, blue] = await pixels(page, shot, 0.03);
    expect(Math.max(red, green, blue), `turn ${turn}`).toBeLessThan(8);
  }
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
    await live(screen);
    await expect(screen.getByRole('button', { name: 'Play animation' })).toBeVisible();
  });

  test('the live animation takes the place of the still picture without a jump', async ({ page }, info) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(/clip-[\w-]+\.[\w.]*bin/, async (route) => {
      await held;
      await route.continue();
    });
    const screen = await openExercise(page, pulldown, 'dark');
    const picture = screen.getByTestId('exercise-animation').getByRole('img').first();
    await expect(screen.getByTestId('exercise-canvas')).toHaveCSS('opacity', '0');
    await settle(page);
    const before = await picture.screenshot({ path: info.outputPath('still.png') });
    release();
    await live(screen);
    await settle(page);
    const after = await picture.screenshot({ path: info.outputPath('live.png') });
    const difference = await page.evaluate(async (shots) => {
      const [one, two] = await Promise.all(
        shots.map(async (shot) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
          const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      return one.reduce((sum, value, i) => sum + Math.abs(value - two[i]), 0) / one.length;
    }, [before.toString('base64'), after.toString('base64')]);
    // Out of 255, over all pixels. A shift of two pixels already gives more than this.
    expect(difference).toBeLessThan(1.5);
  });
});

test('the legend and the play button share a row in every language', async ({ page }, info) => {
  test.slow(); // Fourteen layouts, each drawn anew.
  const screen = await openExercise(page, squat);
  const stage = screen.getByTestId('exercise-stage');
  await live(stage);
  await stage.getByRole('button', { name: 'Pause animation' }).click();
  const legends = new Set<string>();
  for (const language of ['en', 'pt-PT', 'es', 'fr', 'de', 'it', 'ru']) {
    await page.evaluate((value) => {
      const options = new Intl.DateTimeFormat('en').resolvedOptions();
      Intl.DateTimeFormat.prototype.resolvedOptions = () => ({ ...options, locale: value });
      window.dispatchEvent(new Event('languagechange'));
    }, language);
    for (const width of [test.info().project.use.viewport!.width, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await settle(page);
      const [legend, button, card] = await Promise.all(
        [stage.getByTestId('exercise-legend'), stage.getByRole('button'), stage].map(async (part) => (await part.boundingBox())!),
      );
      expect(Math.abs(legend.y + legend.height / 2 - (button.y + button.height / 2)), language).toBeLessThan(1.5);
      expect(button.x, language).toBeGreaterThanOrEqual(legend.x + legend.width);
      expect(card.x + card.width - (button.x + button.width), language).toBeCloseTo(16, 0);
      await stage.screenshot({ path: info.outputPath(`${language}-${width}.png`) });
    }
    legends.add(await stage.getByTestId('exercise-legend').innerText());
  }
  expect(legends.size).toBe(7);
});
