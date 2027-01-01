import { expect, test, type Page } from '@playwright/test';

import { deviceInsets, seedMarketing } from '../support/marketingSeed';

/**
 * Marketing captures for the public website and the repository README.
 *
 * Seeds about six weeks of fictional training, a plan, a measure and a live
 * session, then saves full-viewport PNGs for each theme into
 * `tests/results/website-captures/`. `scripts/website-captures.mjs` turns them
 * into the WebP/MP4/WebM assets. Run both with `npm run website:captures`.
 */

const OUT = 'tests/results/website-captures';
// The profile's default viewport (420 × 719) leaves room for browser chrome; the
// website's phone frame shows the full 420 × 912 screen (1260 × 2736 at 3x).
const FULL_SCREEN = { width: 420, height: 912 };

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

for (const appearance of ['light', 'dark'] as const) {
  test.describe(`website captures (${appearance})`, () => {
    test.beforeEach(({}, info) => {
      test.skip(info.project.name !== 'iphone-air', 'Captures use the iPhone Air profile (1260 × 2736).');
    });

    test(`gallery and hero tabs (${appearance})`, async ({ page }) => {
      await page.setViewportSize(FULL_SCREEN);
      await deviceInsets(page);
      await seedMarketing(page, { appearance, withActive: true });
      await page.goto('/');
      await page.getByRole('tab', { name: 'Dashboard' }).click();
      await expect(page.getByTestId('dashboard-header-title')).toBeVisible();
      await shot(page, `dashboard-${appearance}`);

      await page.getByRole('tab', { name: 'History' }).click();
      await expect(page.getByRole('button', { name: /^Open Push/ }).first()).toBeVisible();
      await shot(page, `history-${appearance}`);

      await page.getByRole('tab', { name: 'Workout', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Finish workout' })).toBeVisible();
      await shot(page, `live-workout-${appearance}`);

      await page.getByRole('tab', { name: 'Plans' }).click();
      await expect(page.getByText('Strength block').first()).toBeVisible();
      await shot(page, `plans-${appearance}`);

      await page.getByRole('tab', { name: 'History' }).click();
      await page.getByRole('button', { name: /^Open Push/ }).first().click();
      await expect(page.getByTestId('workout-details-summary')).toBeVisible();
      await shot(page, `workout-details-${appearance}`);
      await page.goBack();

      await page.getByRole('tab', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Exercises' }).click();
      await page.getByRole('button', { name: 'All exercises, 628 exercises' }).click();
      await expect(page.getByTestId('settings-detail-title').last()).toHaveText('All exercises');
      await shot(page, `exercises-${appearance}`);
    });

    test(`readme screens (${appearance})`, async ({ page }) => {
      // The README keeps its shorter 420 × 719 crop.
      await page.setViewportSize({ width: 420, height: 719 });
      await seedMarketing(page, { appearance, withActive: true });
      await page.goto('/');
      await page.getByRole('tab', { name: 'Dashboard' }).click();
      await expect(page.getByTestId('dashboard-header-title')).toBeVisible();
      await shot(page, `readme-dashboard-${appearance}`);
      await page.getByRole('tab', { name: 'History' }).click();
      await shot(page, `readme-history-${appearance}`);
      await page.getByRole('tab', { name: 'Workout', exact: true }).click();
      await shot(page, `readme-live-workout-${appearance}`);
      await page.getByRole('tab', { name: 'Plans' }).click();
      await shot(page, `readme-plans-${appearance}`);
      await page.getByRole('tab', { name: 'History' }).click();
      await page.getByRole('button', { name: /^Open Push/ }).first().click();
      await expect(page.getByTestId('workout-details-summary')).toBeVisible();
      await shot(page, `readme-workout-details-${appearance}`);
      await page.goBack();
      await page.getByRole('tab', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Exercises' }).click();
      await page.getByRole('button', { name: 'All exercises, 628 exercises' }).click();
      await shot(page, `readme-exercises-${appearance}`);
    });
  });
}
