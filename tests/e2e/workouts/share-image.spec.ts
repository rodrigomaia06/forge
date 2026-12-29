import { expect, test, type Page } from '@playwright/test';

const now = Date.now();
const m = (id: string, kind: string, unit: string, value: number) => ({ id, kind, unit, value });
const strengthSet = (id: string, weight: string, reps: string) => ({
  id,
  weight,
  reps,
  completed: true,
});

const longName =
  'Upper Body Hypertrophy Session With An Extremely Long Workout Name That Must Wrap';
const workout = {
  id: 'share-workout',
  name: longName,
  type: 'Strength',
  startedAt: now - 3600000,
  completedAt: now,
  durationSeconds: 3600,
  exercises: [
    {
      id: 'ex-bench',
      name: 'Barbell bench press with a pause on the chest',
      trackingType: 'weight-reps',
      sets: [
        strengthSet('b1', '60', '10'),
        strengthSet('b2', '80', '8'),
        strengthSet('b3', '80', '6'),
      ],
    },
    {
      id: 'ex-pullup',
      name: 'Pull-up',
      trackingType: 'bodyweight-reps',
      sets: [
        {
          id: 'p1',
          weight: '',
          reps: '',
          completed: true,
          measurements: [m('p1r', 'reps', 'count', 12)],
        },
      ],
    },
    {
      id: 'ex-plank',
      name: 'Plank',
      trackingType: 'duration',
      sets: [
        {
          id: 'k1',
          weight: '',
          reps: '',
          completed: true,
          measurements: [m('k1d', 'duration', 'sec', 90)],
        },
      ],
    },
    {
      id: 'ex-run',
      name: 'Treadmill run',
      trackingType: 'distance-duration',
      sets: [
        {
          id: 'r1',
          weight: '',
          reps: '',
          completed: true,
          measurements: [m('r1k', 'distance', 'km', 5), m('r1d', 'duration', 'sec', 1800)],
        },
      ],
    },
  ],
};

async function seed(
  page: Page,
  appearance: string,
  completedWorkouts: unknown[] = [workout],
  extra: object = {},
) {
  await page.addInitScript(
    ({ appearance, completedWorkouts, extra }) => {
      localStorage.setItem('@forge/settings-preferences', JSON.stringify({ appearance, ...extra }));
      localStorage.setItem('@forge/completed-workouts', JSON.stringify(completedWorkouts));
    },
    { appearance, completedWorkouts, extra },
  );
  await page.goto('/');
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: /^Open Upper Body/ }).click();
}

async function openShareImage(page: Page, workoutId = 'share-workout') {
  await expect(page.getByRole('button', { name: 'Workout options' })).toBeVisible();
  // The Share as image entry is native-only, so web reaches the screen through the
  // navigation prop of the mounted workout details screen (test-only, no app hook).
  // The details screen mounts after the history row's click, so retry until it is there.
  await expect(async () => page.evaluate((id) => {
    // Depends on React internals (`__reactFiber$` keys): web has no test-only route to WorkoutShareImage.
    const root = document.querySelector('#root') ?? document.body;
    const key = Object.keys(root.firstElementChild ?? root).find((k) => k.startsWith('__reactFiber'));
    const hostFiber = ((root.firstElementChild ?? root) as unknown as Record<string, any>)[key!];
    // The element may still point at React's previous tree, which lacks a screen mounted since.
    const stack = [hostFiber, hostFiber.alternate];
    while (stack.length) {
      const fiber = stack.pop();
      if (!fiber) continue;
      const nav = fiber.memoizedProps?.navigation;
      if (nav?.navigate && fiber.memoizedProps?.route?.name === 'WorkoutDetails') return nav.navigate('WorkoutShareImage', { workoutId: id });
      stack.push(fiber.sibling, fiber.child);
    }
    throw new Error('WorkoutDetails screen not mounted');
  }, workoutId)).toPass();
  await expect(page.getByTestId('workout-share-card')).toBeVisible();
}

const level = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).click();

for (const appearance of ['light', 'dark']) {
  test(`share image card shows the detail of each level (${appearance})`, async ({
    page,
  }, info) => {
    await seed(page, appearance);
    await openShareImage(page);
    const card = page.getByTestId('workout-share-card');
    const shot = async (name: string) => {
      await page.waitForTimeout(300);
      await page.screenshot({ path: info.outputPath(`share-image-${name}-${appearance}.png`) });
      // An element shot is clipped to the scroll viewport, so grow it to fit the whole card.
      const viewport = page.viewportSize()!;
      const box = (await card.boundingBox())!;
      await page.setViewportSize({ width: viewport.width, height: Math.ceil(box.height) + 400 });
      await page.waitForTimeout(300);
      await card.screenshot({ path: info.outputPath(`share-card-${name}-${appearance}.png`) });
      await page.setViewportSize(viewport);
    };

    // Standard is the default level.
    await expect(page.getByRole('radio', { name: 'Standard', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // View-shot cannot capture on web, so the button is not offered there.
    await expect(page.getByRole('button', { name: 'Share image', exact: true })).toHaveCount(0);

    await level(page, 'Compact');
    await expect(card.getByTestId('workout-share-name')).toHaveText(longName);
    await expect(card.getByTestId('workout-share-stats')).toContainText('1h 00m');
    await expect(card.getByTestId('workout-share-stats')).toContainText('4Exercises');
    await expect(card.getByTestId('workout-share-stats')).toContainText('6Sets');
    await expect(card.getByTestId('workout-share-stats')).toContainText('1,720 kg');
    await expect(card.getByTestId('workout-share-exercise')).toHaveCount(0);
    await shot('compact');

    await level(page, 'Standard');
    await expect(card.getByTestId('workout-share-exercise')).toHaveCount(4);
    await expect(card).toContainText('Barbell bench press with a pause on the chest');
    await expect(card).toContainText('3 sets · Best 80 kg × 8 reps');
    await expect(card).toContainText('1 set · Best 12 reps');
    await expect(card).toContainText('1 set · Best 01:30');
    await expect(card).toContainText('1 set · Best 5 km × 30:00');
    await expect(card.getByTestId('workout-share-sets')).toHaveCount(0);
    await shot('standard');

    await level(page, 'Detailed');
    await expect(card.getByTestId('workout-share-sets')).toHaveCount(4);
    await expect(card).toContainText('60 kg × 10 reps');
    await expect(card).toContainText('80 kg × 6 reps');
    await expect(card).toContainText('Treadmill run');
    await shot('detailed');
  });
}

test('the whole card stays inside its box and scrolls into view at Detailed', async ({ page }) => {
  await seed(page, 'light');
  await openShareImage(page);
  const card = page.getByTestId('workout-share-card');
  await level(page, 'Detailed');
  await expect(card).toContainText('Treadmill run');
  const lastChip = card.getByTestId('workout-share-sets').last().locator('xpath=./*').last();
  await lastChip.scrollIntoViewIfNeeded();
  await expect(lastChip).toBeVisible();
  await expect(lastChip).toContainText('5 km');
  const chip = (await lastChip.boundingBox())!;
  const frame = (await card.boundingBox())!;
  const preview = (await page.getByTestId('workout-share-preview').boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(chip.y + chip.height).toBeLessThanOrEqual(frame.y + frame.height);
  // The preview reserves the card's full height and the page can scroll to its end.
  expect(preview.y + preview.height).toBeGreaterThanOrEqual(frame.y + frame.height - 1);
  expect(frame.y + frame.height).toBeLessThanOrEqual(viewport.height);
});

test('share image card respects units and caps long workouts', async ({ page }) => {
  const many = {
    ...workout,
    id: 'share-many',
    exercises: Array.from({ length: 14 }, (_, index) => ({
      id: `ex-${index}`,
      name: `Exercise ${index + 1}`,
      trackingType: 'weight-reps',
      sets: Array.from({ length: index === 0 ? 12 : 1 }, (_, s) =>
        strengthSet(`s-${index}-${s}`, '100', '5'),
      ),
    })),
  };
  await seed(page, 'light', [many], { units: 'imperial' });
  await openShareImage(page, 'share-many');
  const card = page.getByTestId('workout-share-card');
  await level(page, 'Detailed');
  await expect(card.getByTestId('workout-share-exercise')).toHaveCount(12);
  await expect(card).toContainText('+2 more exercises');
  await expect(card).toContainText('+2 more sets');
  await expect(card).toContainText('220.5 lb × 5 reps');
  await expect(card.getByTestId('workout-share-stats')).toContainText('lb');
});

test('Share workout offers only the Forge file on web', async ({ page }) => {
  await seed(page, 'light');
  await page.getByRole('button', { name: 'Workout options', exact: true }).click();
  await page.getByRole('button', { name: 'Share workout', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Share as image', exact: true })).toHaveCount(0);
  // The file path keeps using the existing share; no image route opens.
  await page.getByRole('button', { name: 'Share Forge file', exact: true }).click();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('workout-share-card')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Workout options', exact: true })).toBeVisible();
});
