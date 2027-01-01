import { expect, test, type Locator, type Page } from '@playwright/test';


// The dashboard now ships empty and the user adds tiles themselves, so these
// tests seed the full set of tiles (the previous default) to exercise tile
// behaviour. The empty default + add flow is covered separately below.
const DASHBOARD_TILE_KINDS = [
  'start', 'week', 'training-time', 'last-workout', 'volume',
  'rest-stats', 'muscle-balance', 'consistency', 'streak', 'muscle-heatmap',
];
async function seedFullDashboard(page: Page): Promise<void> {
  // Only seed when nothing is saved yet, so a test that removes a tile and
  // reloads still sees its change persist (this init script re-runs per load).
  await page.addInitScript((kinds) => {
    if (localStorage.getItem('@forge/dashboard-layout-v1')) return;
    localStorage.setItem(
      '@forge/dashboard-layout-v1',
      JSON.stringify(kinds.map((kind) => ({ id: kind, kind, visible: true }))),
    );
  }, DASHBOARD_TILE_KINDS);
}

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await seedFullDashboard(page);
  });

  test('fresh install starts with Suggested workout, Calendar, Streak and Consistency', async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('@forge/dashboard-layout-v1'));
    await page.goto('/');
    await expect(page.getByTestId('dashboard-start-card')).toBeVisible();
    await expect(page.getByTestId('dashboard-calendar')).toBeVisible();
    await expect(page.getByTestId('dashboard-empty')).toHaveCount(0);
    await expect(page.getByTestId('dashboard-week-card')).toHaveCount(0);
  });

  test('shows the empty state with every widget hidden and adds a widget from the popup chooser', async ({ page }) => {
    // Override the seeded layout with an empty saved layout (every tile hidden).
    await page.addInitScript((kinds) => {
      localStorage.setItem(
        '@forge/dashboard-layout-v1',
        JSON.stringify(kinds.map((kind) => ({ id: kind, kind, visible: false }))),
      );
    }, DASHBOARD_TILE_KINDS);
    await page.goto('/');

    await expect(page.getByText('Build your dashboard')).toBeVisible();
    await expect(page.getByTestId('dashboard-week-card')).toHaveCount(0);

    await page.getByRole('button', { name: 'Add widgets' }).click();
    await page.getByRole('button', { name: 'Show This week tile' }).click();
    await expect(page.getByTestId('dashboard-week-card')).toBeVisible();
  });

  test('matches the phone visual baseline', async ({ page }, testInfo) => {
    test.skip(testInfo.project.use.isMobile !== true, 'The baseline targets configured phone profiles.');
    await page.goto('/');

    await expect(page.getByTestId('dashboard-header-title')).toBeVisible();
    await expect(page.getByTestId('dashboard-start-card')).toBeVisible();
    await expect(page).toHaveScreenshot('dashboard.png', {
      fullPage: true,
      // The title is time-of-day dependent; the week strip and training-time
      // chart highlight "today", so all three drift with the clock.
      mask: [
        page.getByTestId('dashboard-header-title'),
        page.getByTestId('dashboard-week-card'),
        page.getByTestId('dashboard-training-time'),
      ],
    });
  });

  test('surfaces the summary cards computed from history', async ({ page }) => {
    await page.addInitScript(() => {
      const now = new Date();
      const noon = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12).getTime();
      localStorage.setItem('@forge/completed-workouts', JSON.stringify([
        {
          id: 'seed-a', name: 'Push - Strength', type: 'Strength',
          startedAt: noon(1) - 3600_000, completedAt: noon(1), durationSeconds: 3600, note: '',
          exercises: [{ id: 'e1', name: 'Bench', sets: [{ id: 's1', weight: '100', reps: '5', completed: true }] }],
        },
      ]));
    });
    await page.goto('/');

    await expect(page.getByTestId('dashboard-start-card')).toBeVisible();
    await expect(page.getByTestId('dashboard-week-card')).toContainText('This week');
    await expect(page.getByTestId('dashboard-training-time')).toContainText('Training time');
    await expect(page.getByTestId('dashboard-last-workout')).toContainText('Push - Strength');
    await expect(page.getByTestId('dashboard-volume')).toContainText('500 kg');
  });

  test('opens the workout source chooser from the header action', async ({ page }, info) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Start workout' }).first().click();
    const chooser = page.getByTestId('dashboard-workout-source-chooser');
    await expect(chooser).toBeVisible();
    await expect(chooser.getByRole('button', { name: 'Blank workout' })).toBeVisible();
    await expect(chooser.getByRole('button')).toHaveCount(2);
    if (info.project.use.isMobile) {
      await expect(chooser).toBeInViewport({ ratio: 0.99 });
      await chooser.screenshot({ animations: 'disabled', path: info.outputPath('start-picker-empty.png') });
    }
  });

  test('starts the suggested routine directly from the hero', async ({ page }) => {
    await page.addInitScript(() => {
      const now = new Date();
      const noon = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12).getTime();
      localStorage.setItem('@forge/completed-workouts', JSON.stringify([
        {
          id: 'seed-push', name: 'PPL - Push', type: 'Strength', planId: 'p1', routineId: 'r1',
          startedAt: noon(2) - 3600_000, completedAt: noon(2), durationSeconds: 3600, note: '', exercises: [],
        },
      ]));
      localStorage.setItem('@forge/plans-v1', JSON.stringify({
        plans: [{
          id: 'p1', name: 'PPL', createdAt: 0, updatedAt: 0, routines: [
            { id: 'r1', name: 'Push', type: 'Strength', exercises: [], createdAt: 0, updatedAt: 0 },
            { id: 'r2', name: 'Pull', type: 'Strength', exercises: [{ id: 'x', name: 'Row', sets: [{}, {}, {}] }], createdAt: 0, updatedAt: 0 },
          ],
        }],
        standaloneRoutines: [],
      }));
    });
    await page.goto('/');

    const hero = page.getByTestId('dashboard-start-card');
    await expect(hero).toContainText('Suggested workout');
    await expect(hero).toContainText('Pull');
    await hero.getByRole('button', { name: 'Start Pull' }).click();
    await expect(page.getByRole('tab', { name: 'Workout' })).toHaveAttribute('aria-selected', 'true');
  });

  test('explains the suggestion only from the card\'s info button', async ({ page }, info) => {
    await page.addInitScript(() => {
      const now = new Date();
      const at = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12).getTime();
      const ids = ['push', 'pull', 'legs'];
      // A rotation every other day; the last session, two days ago, was Push.
      localStorage.setItem('@forge/completed-workouts', JSON.stringify(Array.from({ length: 13 }, (_, i) => ({
        id: `s${i}`, name: ids[i % 3], type: 'Strength', planId: 'p1', routineId: ids[i % 3],
        startedAt: at(26 - i * 2) - 3600_000, completedAt: at(26 - i * 2), durationSeconds: 3600, note: '', exercises: [],
      }))));
      localStorage.setItem('@forge/plans-v1', JSON.stringify({
        plans: [{
          id: 'p1', name: 'PPL', createdAt: 0, updatedAt: 0,
          routines: ['Push', 'Pull', 'Legs'].map((name) => ({ id: name.toLowerCase(), name, type: 'Strength', exercises: [], createdAt: 0, updatedAt: 0 })),
        }],
        standaloneRoutines: [],
      }));
    });
    await page.goto('/');
    const hero = page.getByTestId('dashboard-start-card');
    await expect(hero).toContainText('PPL - Pull');
    const reason = page.getByText('You usually do Pull after Push.', { exact: true });
    await expect(reason).toHaveCount(0);
    const button = hero.getByRole('button', { name: 'About Suggested workout' });
    await hero.screenshot({ animations: 'disabled', path: info.outputPath('suggested-card.png') });
    await button.click();
    await expect(reason).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: info.outputPath('suggestion-reason.png') });
    await page.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(reason).toHaveCount(0);

    // Edit mode uses the corner for its own controls.
    await page.getByRole('button', { name: 'Edit dashboard' }).click();
    await expect(page.getByRole('button', { name: 'Hide Suggested workout tile' })).toBeVisible();
    await expect(button).toHaveCount(0);
  });

  test('opens few routines beside the suggestion and many in their own section', async ({ page }, info) => {
    await page.addInitScript(() => {
      localStorage.setItem('@forge/settings-preferences', JSON.stringify({ appearance: 'dark' }));
      const routine = (id: string, name: string) => ({
        id, name, type: 'Strength', exercises: [], createdAt: 0, updatedAt: 0,
      });
      localStorage.setItem('@forge/plans-v1', JSON.stringify({
        standaloneRoutines: [
          {
            ...routine('upper', 'Upper body'),
            exercises: [{ id: 'upper-row', name: 'Barbell Row', sets: [{}, {}, {}] }],
          },
          routine('lower', 'Lower body'),
          routine('full', 'Full body'),
        ],
        plans: [
          ...['Strength block', 'Weekend plan', 'Travel plan'].map((name, index) => ({
            id: `plan-${index}`, name, createdAt: 0, updatedAt: 0,
            routines: [routine(`plan-routine-${index}`, 'Day 1')],
          })),
          { id: 'empty', name: 'Empty plan', createdAt: 0, updatedAt: 0, routines: [] },
        ],
      }));
    });
    await page.goto('/');
    await expect(page.getByTestId('dashboard-start-card')).toContainText('Upper body');
    await page.getByRole('button', { name: 'Start workout', exact: true }).click();
    const chooser = page.getByTestId('dashboard-workout-source-chooser');
    const start = chooser.getByRole('button', { name: 'Start suggested workout: Upper body' });
    const routines = chooser.getByRole('button', { name: 'Routines, 3 saved', exact: true });
    const plans = chooser.getByRole('button', { name: 'Plans, 3 saved', exact: true });
    const blank = chooser.getByRole('button', { name: 'Blank workout', exact: true });
    const lower = chooser.getByRole('button', { name: 'Use Lower body routine, Strength' });
    await expect(start).toBeVisible();
    await expect(chooser.getByText('Suggested', { exact: true })).toBeVisible();
    await expect(blank).toBeVisible();
    await expect(routines).toHaveAttribute('aria-expanded', 'false');
    await expect(lower).toHaveCount(0);
    const shot = async (name: string) => {
      if (!info.project.use.isMobile) return;
      await expect(chooser).toBeInViewport({ ratio: 0.99 });
      await chooser.screenshot({ animations: 'disabled', path: info.outputPath(`start-picker-${name}.png`) });
    };
    await shot('suggestion');

    // Three routines open in the suggestion's place, and the tile closes them again.
    await routines.click();
    await expect(routines).toHaveAttribute('aria-expanded', 'true');
    await expect(lower).toBeVisible();
    await expect(start).toHaveCount(0);
    await shot('few');
    await routines.click();
    await expect(routines).toHaveAttribute('aria-expanded', 'false');
    await expect(start).toBeVisible();

    // Three plans are too many for that: they get a section, which the back request leaves first.
    await expect(plans).not.toHaveAttribute('aria-expanded');
    const back = chooser.getByRole('button', { name: 'Back to workout sources' });
    const planRoutines = chooser.getByRole('button', { name: 'Use Day 1 routine, Strength' });
    await plans.click();
    await expect(planRoutines).toHaveCount(3);
    await expect(chooser.getByText('Empty plan', { exact: true })).toHaveCount(0);
    await expect(blank).toHaveCount(0);
    await shot('section');
    await back.click();
    await expect(start).toBeVisible();
    await plans.click();
    await page.keyboard.press('Escape');
    await expect(start).toBeVisible();
    await expect(chooser).toBeVisible();

    // A pill starts that routine with its plan.
    await plans.click();
    await planRoutines.nth(1).click();
    await expect(page.getByRole('tab', { name: 'Workout', selected: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const active = JSON.parse(localStorage.getItem('@forge/active-workout') ?? 'null');
      return [active?.name, active?.routineId, active?.planId];
    })).toEqual(['Weekend plan - Day 1', 'plan-routine-1', 'plan-1']);
  });

  test('opens a trained day from the week strip', async ({ page }) => {
    await page.addInitScript(() => {
      const now = new Date();
      const noon = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12).getTime();
      localStorage.setItem('@forge/completed-workouts', JSON.stringify([
        {
          id: 'seed-day', name: 'Leg Day', type: 'Strength',
          startedAt: noon(0) - 3600_000, completedAt: noon(0), durationSeconds: 3600, note: '',
          exercises: [{ id: 'e1', name: 'Squat', sets: [{ id: 's1', weight: '120', reps: '5', completed: true }] }],
        },
      ]));
    });
    await page.goto('/');

    // Today's dot is trained; tapping it jumps straight to that session's detail.
    await page.getByTestId('dashboard-week-card').getByRole('button', { name: /workout$/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Leg Day', exact: true })).toBeVisible();
  });

  test('hides and re-shows a dashboard tile in edit mode, persisting across reloads', async ({ page }, testInfo) => {
    await page.goto('/');
    await expect(page.getByTestId('dashboard-week-card')).toBeVisible();
    // No hide control outside edit mode.
    await expect(page.getByRole('button', { name: 'Hide This week tile' })).toHaveCount(0);

    // Edit mode shows an explicit Hide control on every tile.
    await page.getByRole('button', { name: 'Edit dashboard' }).click();
    await page.waitForTimeout(250);
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('dashboard-editing.png') });
    }
    await page.getByRole('button', { name: 'Hide This week tile' }).click();
    await expect(page.getByTestId('dashboard-week-card')).toHaveCount(0);

    // The hidden tile is listed under Hidden tiles while editing.
    const hidden = page.getByTestId('dashboard-hidden-tiles');
    await hidden.scrollIntoViewIfNeeded();
    await expect(hidden.getByRole('button', { name: 'Show This week tile' })).toBeVisible();
    if (testInfo.project.use.isMobile === true) {
      await page.waitForTimeout(250);
      await hidden.screenshot({ path: testInfo.outputPath('dashboard-hidden-tiles.png') });
    }

    // The change persists across a fresh load.
    await page.goto('/');
    await expect(page.getByTestId('dashboard-week-card')).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit dashboard' }).click();
    const show = page.getByRole('button', { name: 'Show This week tile' });
    await show.scrollIntoViewIfNeeded();
    await show.click();
    await expect(page.getByTestId('dashboard-week-card')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show This week tile' })).toHaveCount(0);
  });

  test('a dragged tile cannot be moved over the More tiles list', async ({ page }, testInfo) => {
    // Two small tiles, so the whole edit list (and More tiles) fits on screen.
    await page.addInitScript((kinds) => {
      localStorage.setItem(
        '@forge/dashboard-layout-v1',
        JSON.stringify(kinds.map((kind) => ({ id: kind, kind, visible: kind === 'streak' || kind === 'last-workout' }))),
      );
    }, DASHBOARD_TILE_KINDS);
    await page.goto('/');
    await page.getByRole('button', { name: 'Edit dashboard' }).click();
    const more = page.getByTestId('dashboard-hidden-tiles');
    await expect(more).toBeVisible();
    const moreBox = (await more.boundingBox())!;
    const handle = page.getByRole('button', { name: /^Reorder .* tile$/ }).first();
    const handleBox = (await handle.boundingBox())!;
    const startX = handleBox.x + handleBox.width / 2;
    const startY = handleBox.y + handleBox.height / 2;
    const endY = moreBox.y + moreBox.height - 10;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.waitForTimeout(180);
    for (let step = 1; step <= 20; step += 1) {
      await page.mouse.move(startX, startY + ((endY - startY) * step) / 20);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(150);
    // While held at the bottom, the dragged tile stops above More tiles.
    const dragged = (await handle.locator('xpath=..').boundingBox())!;
    expect(dragged.y + dragged.height).toBeLessThanOrEqual(moreBox.y + 1);
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('dashboard-drag-limit.png') });
    }
    await page.mouse.up();
  });

  test('collapses the header to a single Done control while editing', async ({ page }, testInfo) => {
    await page.goto('/');
    const header = page.getByTestId('dashboard-header');
    await expect(header.getByRole('button', { name: 'Edit dashboard' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Start workout' })).toBeVisible();

    await header.getByRole('button', { name: 'Edit dashboard' }).click();
    // While editing there is only a Done control — no Start-workout to mis-tap.
    await expect(header.getByRole('button', { name: 'Done editing dashboard' })).toBeVisible();
    if (testInfo.project.use.isMobile === true) {
      await header.screenshot({ path: testInfo.outputPath('editing-header-done.png') });
    }
    await expect(header.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
    await expect(header.getByRole('button', { name: 'Edit dashboard' })).toHaveCount(0);

    await header.getByRole('button', { name: 'Done editing dashboard' }).click();
    await expect(header.getByRole('button', { name: 'Start workout' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Done editing dashboard' })).toHaveCount(0);
  });

  test('uses one title baseline and typography across primary tabs', async ({ page }) => {
    await page.goto('/');
    const readTitle = async (locator: ReturnType<typeof page.locator>) =>
      locator.evaluate((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          x: rect.x,
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          textShadow: style.textShadow,
        };
      });

    const dashboardTitle = await readTitle(page.getByTestId('dashboard-header-title'));
    await page.getByRole('tab', { name: 'History' }).click();
    const historyTitle = await readTitle(page.getByTestId('history-title'));
    await page.getByRole('tab', { name: 'Plans' }).click();
    const plansTitle = await readTitle(page.getByText('Plans', { exact: true }));
    await page.getByRole('tab', { name: 'Settings' }).click();
    const settingsTitle = await readTitle(page.getByTestId('settings-title'));

    // A greeting too wide for a narrow phone steps down to stay on one line.
    expect(parseFloat(dashboardTitle.fontSize)).toBeLessThanOrEqual(parseFloat(historyTitle.fontSize));
    for (const title of [historyTitle, plansTitle, settingsTitle]) {
      expect(Math.abs(title.x - dashboardTitle.x)).toBeLessThanOrEqual(3);
      expect(title.fontFamily).toBe(dashboardTitle.fontFamily);
      expect(title.fontSize).toBe(historyTitle.fontSize);
      expect(title.fontWeight).toBe(dashboardTitle.fontWeight);
      expect(title.lineHeight).toBe(dashboardTitle.lineHeight);
      expect(title.letterSpacing).toBe(dashboardTitle.letterSpacing);
      expect(title.textShadow).toBe(dashboardTitle.textShadow);
    }
  });

  test('keeps one persistent dock and moves its selected indicator between tabs', async ({ page }, testInfo) => {
    await page.goto('/');

    const dock = page.getByTestId('dashboard-dock-cylinder');
    const indicator = page.getByTestId('dashboard-nav-selection-pill');
    await expect(dock).toHaveCount(1);
    await expect(page.getByRole('tab', { name: 'Dashboard' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    const dashboardIndicator = await indicator.boundingBox();
    const dashboardIcon = await page
      .getByRole('tab', { name: 'Dashboard' })
      .locator('svg')
      .boundingBox();
    const inactiveHistoryIcon = await page
      .getByRole('tab', { name: 'History' })
      .locator('svg')
      .boundingBox();
    expect(dashboardIcon?.width).toBeGreaterThan(inactiveHistoryIcon?.width ?? 0);
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByTestId('history-title')).toBeVisible();
    await expect(dock).toHaveCount(1);
    await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
    await expect(indicator).toBeVisible();
    await page.waitForTimeout(180);
    const historyIndicator = await indicator.boundingBox();
    const historyIcon = await page
      .getByRole('tab', { name: 'History' })
      .locator('svg')
      .boundingBox();
    const inactiveDashboardIcon = await page
      .getByRole('tab', { name: 'Dashboard' })
      .locator('svg')
      .boundingBox();
    expect(historyIcon?.width).toBeGreaterThan(inactiveDashboardIcon?.width ?? 0);

    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
    const retainedHistoryIndicator = await indicator.boundingBox();

    expect(dashboardIndicator).not.toBeNull();
    expect(historyIndicator).not.toBeNull();
    expect(retainedHistoryIndicator).not.toBeNull();
    expect(historyIndicator?.x).toBeGreaterThan(dashboardIndicator?.x ?? 0);
    expect(retainedHistoryIndicator?.x).toBeCloseTo(historyIndicator?.x ?? 0, 0);

    // The selected capsule is measured from each tab's actual slot. Validate
    // every no-workout root rather than assuming equal four-tab arithmetic.
    for (const tabName of ['Dashboard', 'History', 'Plans', 'Settings']) {
      await page.getByRole('tab', { name: tabName }).click();
      await page.waitForTimeout(180);
      const activeTab = await page.getByRole('tab', { name: tabName }).boundingBox();
      const activeIndicator = await indicator.boundingBox();
      expect(activeTab).not.toBeNull();
      expect(activeIndicator).not.toBeNull();
      if (!activeTab || !activeIndicator) throw new Error('Expected dock geometry');
      expect(Math.abs((activeIndicator.x + activeIndicator.width / 2) - (activeTab.x + activeTab.width / 2))).toBeLessThanOrEqual(3);
    }
    if (testInfo.project.use.isMobile === true) await page.screenshot({ path: testInfo.outputPath('four-tab-selection-centred-phone.png'), fullPage: true });
  });

  test('keeps the five-tab dock selection centred during an active workout', async ({ page }, testInfo) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Start workout' }).first().click();
    await page
      .getByTestId('dashboard-workout-source-chooser')
      .getByRole('button', { name: 'Blank workout' })
      .click();
    // A blank workout now lands on the empty session (no auto-opened picker).
    await expect(page.getByRole('button', { name: 'Add exercise', exact: true })).toBeVisible();

    const indicator = page.getByTestId('dashboard-nav-selection-pill');
    for (const tabName of ['Dashboard', 'History', 'Workout', 'Plans', 'Settings']) {
      await page.getByRole('tab', { name: tabName }).click();
      await page.waitForTimeout(180);
      const activeTab = await page.getByRole('tab', { name: tabName }).boundingBox();
      const activeIndicator = await indicator.boundingBox();
      expect(activeTab).not.toBeNull();
      expect(activeIndicator).not.toBeNull();
      if (!activeTab || !activeIndicator) throw new Error('Expected active-workout dock geometry');
      expect(
        Math.abs(
          activeIndicator.x + activeIndicator.width / 2 - (activeTab.x + activeTab.width / 2),
        ),
      ).toBeLessThanOrEqual(3);
    }
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('five-tab-selection-centred-phone.png'), fullPage: true });
    }
  });

  test('uses the Forge semantic scale for page and supporting text', async ({ page }) => {
    await page.goto('/');

    const readTextMetrics = async (locator: ReturnType<typeof page.locator>) =>
      locator.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return { fontSize: style.fontSize, lineHeight: style.lineHeight };
      });

    await expect(page.getByTestId('dashboard-header-title')).toBeVisible();
    const sectionTitle = page.getByText('This week', { exact: true });
    await expect(sectionTitle).toBeVisible();
    // The greeting keeps the root-title line height; only a too-wide greeting shrinks (to 70% at most).
    const greeting = await readTextMetrics(page.getByTestId('dashboard-header-title'));
    expect(greeting.lineHeight).toBe('42px');
    expect(parseFloat(greeting.fontSize)).toBeLessThanOrEqual(31);
    expect(parseFloat(greeting.fontSize)).toBeGreaterThanOrEqual(31 * 0.7);
    expect(await readTextMetrics(sectionTitle)).toEqual({
      fontSize: '18px',
      lineHeight: '24px',
    });
    await page.getByRole('tab', { name: 'History' }).click();
    expect(await readTextMetrics(page.getByTestId('history-title'))).toEqual({
      fontSize: '31px',
      lineHeight: '42px',
    });
  });
});
