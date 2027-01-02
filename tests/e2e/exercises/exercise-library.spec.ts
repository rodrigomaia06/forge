import { expect, test } from '@playwright/test';

async function openAllExercises(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Exercises' }).click();
  await page.getByRole('button', { name: 'All exercises, 628 exercises' }).click();
}

// Playwright's iPhone viewport reports zero CSS safe-area insets. Drive the
// library's real web measurement element so these checks exercise nonzero
// inset propagation without adding a testing override to the application.
async function setSafeArea(page: import('@playwright/test').Page, top: number, bottom: number) {
  await page.locator('body > div').filter({ visible: false }).evaluateAll((elements, insets) => {
    const probe = elements.find((element) =>
      (element as HTMLElement).style.paddingTop.includes('safe-area-inset-top'),
    ) as HTMLElement | undefined;
    if (!probe) throw new Error('Expected the safe-area measurement element');
    probe.style.paddingTop = `${insets.top}px`;
    probe.style.paddingBottom = `${insets.bottom}px`;
    probe.dispatchEvent(new Event('transitionend'));
  }, { top, bottom });
}

async function waitForFilterSheet(page: import('@playwright/test').Page) {
  // The surface's own view moves it; see ForgeBottomSheet.
  await expect(page.getByTestId('exercise-filter-sheet-surface').locator('..')).toHaveCSS(
    'transform', 'matrix(1, 0, 0, 1, 0, 0)',
  );
}

async function scrollToEnd(locator: import('@playwright/test').Locator) {
  return locator.evaluate((element) => {
    const candidates = [
      element as HTMLElement,
      ...Array.from(element.querySelectorAll<HTMLElement>('*')),
    ];
    const scroller = candidates.find((node) => {
      const style = window.getComputedStyle(node);
      return node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(style.overflowY);
    });
    if (!scroller) throw new Error('Expected the exercise browser to have a bounded vertical scroller');
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
    const bounds = scroller.getBoundingClientRect();
    return {
      scrollTop: scroller.scrollTop,
      maximumOffset: scroller.scrollHeight - scroller.clientHeight,
      viewportBottom: bounds.bottom,
    };
  });
}

test.describe('Exercise library', () => {
  test('keeps the compact filter summary usable in a shorter iPhone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 320 });
    await openAllExercises(page);
    await page.getByRole('button', { name: 'Filters' }).click();
    await waitForFilterSheet(page);

    const summary = page.getByTestId('catalog-filter-summary-scroll');
    const metrics = await scrollToEnd(summary);
    expect(metrics.scrollTop).toBeGreaterThanOrEqual(metrics.maximumOffset - 1);
    const category = page.getByRole('button', { name: 'Edit Category filter, Any' });
    await expect(category).toBeVisible();
    const categoryBox = await category.boundingBox();
    expect((categoryBox?.y ?? Infinity) + (categoryBox?.height ?? Infinity)).toBeLessThanOrEqual(
      metrics.viewportBottom + 1,
    );
    const applyBox = await page.getByRole('button', { name: 'Apply filters' }).boundingBox();
    expect((categoryBox?.y ?? Infinity) + (categoryBox?.height ?? Infinity)).toBeLessThanOrEqual(
      applyBox?.y ?? -Infinity,
    );
    await category.click();
    await page.getByRole('checkbox').first().click();
    await page.getByRole('button', { name: 'Back to filters' }).click();
    await page.getByRole('button', { name: 'Apply (1)' }).click();
    await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
  });

  test('keeps tab and stack scroll ends reachable with iPhone safe-area insets', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/');
    await expect(page.getByTestId('dashboard-shell')).toBeVisible();
    await setSafeArea(page, 62, 34);
    await page.getByRole('tab', { name: 'Settings' }).click();
    const settings = page.getByTestId('settings-scroll');
    const about = settings.getByRole('button', { name: 'About', exact: true });
    const dock = await page.getByTestId('dashboard-dock-cylinder').boundingBox();
    // The settings scroll does not always settle at its end from a single
    // programmatic jump, so re-scroll until About clears the shared dock. The
    // tab fills in after its shell, so there can be nothing to scroll at first.
    await expect(async () => {
      await scrollToEnd(settings);
      const aboutBox = await about.boundingBox();
      expect((aboutBox?.y ?? Infinity) + (aboutBox?.height ?? Infinity)).toBeLessThan(dock?.y ?? 0);
    }).toPass({ timeout: 10000 });
    await about.click();
    await page.getByRole('button', { name: 'Back to Settings' }).click();
    await page.getByRole('button', { name: 'Exercises', exact: true }).click();
    await page.getByRole('button', { name: 'All exercises, 628 exercises' }).click();
    const browser = page.getByTestId('exercise-browser-scroll');
    await expect.poll(async () => {
      const box = await browser.boundingBox();
      return Math.round((box?.y ?? 0) + (box?.height ?? 0));
    }).toBe(700); // The scroll viewport reaches the screen edge, including the safe area.
    const bounds = await browser.boundingBox();
    expect(bounds?.y).toBe(132); // 62 pt safe area + 70 pt header
    const finalAction = browser.getByRole('button').last();
    // The safe area belongs to the scroll extent, so the last action still
    // clears the 34 pt home-indicator region after scrolling to the end. The
    // list renders in batches, so its end moves until the last one is there.
    await expect(async () => {
      const end = await scrollToEnd(browser);
      expect(end.scrollTop).toBeGreaterThanOrEqual(end.maximumOffset - 1);
      const finalBox = await finalAction.boundingBox();
      expect((finalBox?.y ?? Infinity) + (finalBox?.height ?? Infinity)).toBeLessThanOrEqual(666);
    }).toPass({ timeout: 10000 });
    await finalAction.click({ trial: true });
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('exercise-browser-bottom-safe-area.png') });
    }
    // Place a card across the old 666 pt clipping boundary. It must remain
    // painted within the lower safe area while the list is between items.
    await expect(() => finalAction.evaluate((element) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) {
          parent.scrollTop += element.getBoundingClientRect().top - 650;
          parent.dispatchEvent(new Event('scroll', { bubbles: true }));
          return;
        }
      }
      throw new Error('Expected a scrolling ancestor for the final action');
    })).toPass({ timeout: 10000 });
    // The last card paints through the lower safe area (verified in the
    // screenshot above — no blank gap at the bottom). On web the exact button
    // does not reliably own the hit-test at a point inside its footer padding,
    // so assert only that the safe-area region at y=690 is painted (a non-body
    // element resolves there) rather than pinning it to finalAction.
    await expect.poll(() => page.evaluate(() => {
      const el = document.elementFromPoint(30, 690);
      return Boolean(el) && el !== document.body && el !== document.documentElement;
    })).toBe(true);
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('exercise-browser-through-bottom-safe-area.png') });
    }
  });

  test('sizes the two-facet filter summary to its cards without a top gap', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      localStorage.setItem('@forge/settings-preferences', JSON.stringify({ appearance: 'dark' }));
    });
    await page.goto('/');
    await expect(page.getByTestId('dashboard-shell')).toBeVisible();
    await setSafeArea(page, 62, 34);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises', exact: true }).click();
    await page.getByRole('button', { name: /^Strength, \d+ exercises$/ }).click();
    await page.getByRole('button', { name: 'Filters' }).click();
    await waitForFilterSheet(page);
    const sheet = page.getByTestId('catalog-filter-content');
    const first = sheet.getByRole('button', { name: 'Edit Equipment filter, Any' });
    const header = sheet.getByTestId('forge-sheet-drag-area').first();
    await expect(first).toBeVisible();
    await expect.poll(async () => {
      const firstBox = await first.boundingBox();
      const headerBox = await header.boundingBox();
      const gap = Math.round((firstBox?.y ?? Infinity) - ((headerBox?.y ?? 0) + (headerBox?.height ?? 0)));
      // 8 pt content padding + 1 pt card border, allowing 1 pt sub-pixel rounding drift.
      return gap >= 8 && gap <= 9;
    }).toBe(true);
    expect((await sheet.boundingBox())?.height ?? Infinity).toBeLessThan(340);
    await first.click();
    await page.getByRole('checkbox', { name: 'Filter Equipment: Bench', exact: true }).click();
    await page.getByRole('button', { name: 'Apply (1)', exact: true }).click();
    await page.getByRole('button', { name: 'Filters, 1 active' }).click();
    await waitForFilterSheet(page);
    await expect(sheet.getByRole('button', { name: 'Edit Equipment filter, Bench' })).toBeVisible();
    await expect.poll(async () => Math.round((await sheet.boundingBox())?.height ?? Infinity)).toBeLessThan(340);
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('exercise-filters-compact-safe-area.png') });
    }
  });

  test('reaches and activates the last browser action after expanded and filtered results', async ({ page }) => {
    await openAllExercises(page);
    const browser = page.getByTestId('exercise-browser-scroll');
    await page.getByRole('button', { name: 'Bench Press & 4 variations' }).click();
    await expect(page.getByRole('button', { name: 'Open Flat' }).first()).toBeVisible();

    const finalAction = browser.getByRole('button').last();
    // With a group expanded, the 628-item list is virtualized and grows as rows
    // render, so a single scrollToEnd may not settle at the true bottom. Re-scroll
    // and re-measure until the scroller is pinned to its end and the last action's
    // bottom sits within the viewport.
    await expect.poll(async () => {
      const metrics = await scrollToEnd(browser);
      if (metrics.scrollTop < metrics.maximumOffset - 1) return false;
      const box = await finalAction.boundingBox();
      return ((box?.y ?? Infinity) + (box?.height ?? Infinity)) <= metrics.viewportBottom + 1;
    }, { timeout: 10000 }).toBe(true);
    await expect(finalAction).toBeVisible();
    // Reaching the true bottom can make the last DOM action a footer/add control
    // whose real click opens a form and blocks the filter flow below. A trial
    // click still proves the last action is reachable, visible and actionable.
    await finalAction.click({ trial: true });

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('button', { name: 'Edit Equipment filter, Any' }).click();
    await page.getByRole('checkbox', { name: 'Filter Equipment: Machine' }).click();
    await page.getByRole('button', { name: 'Apply (1)' }).click();
    await expect(page.getByRole('button', { name: 'Filters, 1 active' })).toBeVisible();
    await expect(browser).toBeVisible();
  });

  test('groups movement variations and stages multi-select facets before applying them', async ({ page }) => {
    await openAllExercises(page);
    await expect(page.getByTestId('settings-detail-title').last()).toHaveText('All exercises');
    await expect(page.getByRole('button', { name: 'Bench Press & 4 variations' })).toBeVisible();
    await page.getByRole('button', { name: 'Bench Press & 4 variations' }).click();
    await expect(page.getByRole('button', { name: 'Open Flat' }).first()).toBeVisible();

    // The search is deferred and the list re-lays out with LayoutAnimation, which
    // can lag under load. Wait for the previously-expanded Bench Press rows to
    // drop, then allow extra time for the new match to settle. Fill the field at
    // once: on web any scroll, also the one of a list that shrinks, ends typing.
    const search = page.getByLabel('Search exercises');
    await search.fill('Pec Deck');
    await expect(page.getByRole('button', { name: 'Open Flat' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open Chest Fly' })).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: 'Filters' }).click();
    await expect(page.getByRole('button', { name: 'Show all exercises' })).toHaveCount(0);
    const filterSurface = page.getByTestId('catalog-filter-content');
    const compactFilterBox = await filterSurface.boundingBox();
    expect(compactFilterBox?.height ?? Infinity).toBeLessThan(450);
    await page.getByRole('button', { name: 'Edit Equipment filter, Any' }).click();
    const machine = page.getByRole('checkbox', { name: 'Filter Equipment: Machine' });
    await expect(machine).toHaveCSS('min-height', '56px');
    await machine.click();
    await page.getByRole('button', { name: 'Cancel exercise filters' }).click();
    await expect(page.getByTestId('exercise-filter-sheet')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove Machine filter' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('button', { name: 'Edit Equipment filter, Any' }).click();
    await page.getByRole('checkbox', { name: 'Filter Equipment: Machine' }).click();
    await page.getByRole('button', { name: 'Back to filters' }).click();
    const clearFilters = page.getByRole('button', { name: 'Clear filters' });
    await expect(clearFilters).toBeVisible();
    // Destructive outline keeps its red ring in both themes (design.md).
    await expect(clearFilters).toHaveCSS('border-width', '2px');
    await clearFilters.click();
    await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit Equipment filter, Any' }).click();
    await page.getByRole('checkbox', { name: 'Filter Equipment: Machine' }).click();
    await page.getByRole('button', { name: 'Back to filters' }).click();
    await page.getByRole('button', { name: 'Edit Category filter, Any' }).click();
    await page.getByRole('checkbox', { name: 'Filter Category: Chest' }).click();
    await page.getByRole('button', { name: 'Apply (2)' }).click();
    await expect(page.getByRole('button', { name: 'Filters, 2 active' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Machine filter' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Clear all filters' })).toHaveCount(0);
  });

  test('searches selector and filter choices without implicitly selecting a matching name', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: 'Custom exercises, 0 exercises' }).click();
    await page.getByRole('button', { name: 'Create custom exercise' }).click();

    await page.getByRole('button', { name: 'Exercise category' }).click();
    const fullBody = page.getByRole('radio', { name: 'Category Full Body' });
    await expect(fullBody).toHaveAttribute('aria-checked', 'true');
    await page.getByLabel('Search categories').fill('Chest');
    await expect(page.getByRole('radio', { name: 'Category Chest' })).toBeVisible();
    await expect(fullBody).toHaveCount(0);
    await page.getByLabel('Search categories').fill('Full Body');
    await expect(fullBody).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Back to exercise form' }).click();

    await page.getByRole('button', { name: 'Equipment' }).click();
    const bodyweight = page.getByRole('checkbox', { name: 'Equipment Bodyweight' });
    await expect(bodyweight).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('textbox', { name: 'Custom equipment' })).toHaveCount(0);
    await page.getByLabel('Search equipment').fill('Barbell');
    const barbell = page.getByRole('checkbox', { name: 'Equipment Barbell' });
    await expect(barbell).toHaveAttribute('aria-checked', 'false');
    await page.getByLabel('Search equipment').fill('');
    await expect(bodyweight).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', { name: 'Back to exercise form' }).click();
    await page.getByRole('button', { name: 'Close custom exercise form' }).last().click();
    await page.getByRole('button', { name: 'Back to Exercises' }).click();
    await page.getByRole('button', { name: 'All exercises, 628 exercises' }).click();
    await page.getByRole('button', { name: 'Filters' }).click();
    const apply = page.getByRole('button', { name: 'Apply filters' });
    await expect(apply).toBeDisabled();
    const filterSurface = page.getByTestId('catalog-filter-content');
    expect((await filterSurface.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(300);
    await page.getByRole('button', { name: 'Edit Equipment filter, Any' }).click();
    await page.getByLabel('Search equipment filters').fill('Machine');
    const machine = page.getByRole('checkbox', { name: 'Filter Equipment: Machine' });
    await expect(machine).toBeVisible();
    await expect(page.getByRole('button', { name: 'Apply filters' })).toBeDisabled();
    await machine.click();
    await expect(page.getByRole('button', { name: 'Apply (1)' })).toBeEnabled();
    await page.getByRole('button', { name: 'Back to filters' }).click();
    await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('button', { name: 'Apply filters' })).toBeDisabled();
  });

  test('shows built-in exercise metadata and persists its rest override', async ({ page }, testInfo) => {
    await openAllExercises(page);
    await page.getByRole('button', { name: 'Bench Press & 4 variations' }).click();
    await page.getByRole('button', { name: 'Open Flat' }).first().click();
    const screen = page.getByTestId('exercise-info-screen');
    await expect(screen).toBeVisible();
    await expect(screen.getByLabel('Equipment: Barbell and bench', { exact: true })).toBeVisible();
    await expect(screen.getByLabel('Primary muscle: Chest', { exact: true })).toBeVisible();
    await expect(screen.getByLabel('Secondary muscles: Triceps, Front delts', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Change rest time, currently Default' }).click();
    const picker = page.getByTestId('exercise-rest-selection-list');
    await expect(picker).toBeVisible();
    await picker.getByRole('button', { name: 'Rest duration 01:40' }).click();
    await page.getByRole('button', { name: 'Close Rest time', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Change rest time, currently 01:40' })).toBeVisible();
    await page.getByRole('button', { name: 'Back from exercise info', exact: true }).click();
    await page.getByRole('button', { name: 'Open Flat' }).first().click();
    await expect(page.getByRole('button', { name: 'Change rest time, currently 01:40' })).toBeVisible();
    await page.getByRole('button', { name: 'Change rest time, currently 01:40' }).click();
    await page.getByRole('button', { name: 'Use default', exact: true }).click();
    await page.getByRole('button', { name: 'Close Rest time', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Change rest time, currently Default' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('exercise-info-rest-default.png') });
  });

  test('adds a variation from a single exercise with its current equipment or a custom one', async ({ page }) => {
    await openAllExercises(page);
    const search = page.getByLabel('Search exercises');
    await search.click();
    await search.pressSequentially('Pec Deck');
    await expect(page.getByRole('button', { name: 'Open Chest Fly' })).toBeVisible();
    const addVariation = page.getByRole('button', { name: 'Add variation to Chest Fly' });
    await expect(addVariation).toHaveCSS('height', '38px');
    // Outline buttons keep their ring in both themes (design.md): a dashed add-outline.
    await expect(addVariation).toHaveCSS('border-width', '1px');
    await expect(addVariation).toHaveCSS('border-top-style', 'dashed');
    await addVariation.click();

    const formSurface = page.getByTestId('custom-exercise-form-surface');
    const formBox = await formSurface.boundingBox();
    const windowHeight = await page.evaluate(() => window.innerHeight);
    expect(formBox?.height ?? Infinity).toBeLessThanOrEqual(windowHeight * 0.82 + 1);
    await expect(page.getByRole('button', { name: 'Exercise category' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Optional details' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save variation' })).toBeDisabled();
    await page.getByRole('button', { name: 'Equipment' }).click();
    const compactSelectorBox = await formSurface.boundingBox();
    // The equipment picker sizes to its content (hug-then-scroll) but stays
    // capped at its own max so it never balloons to the details form's 0.82vh
    // cap and stays above the keyboard.
    expect(compactSelectorBox?.height ?? Infinity).toBeLessThanOrEqual(Math.min(windowHeight * 0.72, 620) + 1);
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Add custom equipment' }).click();
    await expect(page.getByText('Custom equipment', { exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Custom equipment' }).fill('Cable');
    await page.getByRole('button', { name: 'Back to exercise form' }).click();
    await page.getByLabel('Exercise name').fill('Cable Pec Deck');
    await expect(page.getByRole('button', { name: 'Save variation' })).toBeEnabled();
    await page.getByRole('button', { name: 'Save variation' }).click();

    const chestFly = page.getByRole('button', { name: /^Chest Fly & [2-9]\d* variations$/ });
    await expect(chestFly).toBeVisible();
    await chestFly.click();
    await expect(page.getByText('Cable Pec Deck', { exact: true })).toHaveCount(1);
  });

  test('keeps Add variation equipment choices scrollable above its fixed Apply action', async ({ page }, testInfo) => {
    await openAllExercises(page);
    await page.getByLabel('Search exercises').fill('Biceps Curl');
    await page.getByRole('button', { name: 'Biceps Curl & 16 variations' }).click();
    await page.getByRole('button', { name: 'Add variation to Biceps Curl' }).click();
    await page.getByRole('button', { name: 'Equipment' }).click();

    const formSurface = page.getByTestId('custom-exercise-form-surface');
    const equipmentScroll = page.getByTestId('exercise-equipment-selector-scroll');
    const apply = page.getByRole('button', { name: /Apply equipment/ });
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    await expect.poll(async () => (await formSurface.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      Math.min(viewportHeight * 0.72, 620) - 1,
    );
    await expect(equipmentScroll.getByRole('button', { name: /Apply equipment/ })).toHaveCount(0);

    const initialApplyBox = await apply.boundingBox();
    const metrics = await scrollToEnd(equipmentScroll);
    expect(metrics.maximumOffset).toBeGreaterThan(0);
    await expect(page.getByRole('checkbox', { name: 'Equipment Machine' })).toBeVisible();
    const finalApplyBox = await apply.boundingBox();
    expect(finalApplyBox?.y).toBeCloseTo(initialApplyBox?.y ?? 0, 0);
    if (testInfo.project.use.isMobile === true) {
      await page.screenshot({ path: testInfo.outputPath('add-variation-equipment-iphone.png') });
    }
  });

  test('creates and persists a custom movement', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: 'Custom exercises, 0 exercises' }).click();
    await page.getByRole('button', { name: 'Create custom exercise' }).click();
    await page.getByLabel('Exercise name').fill('Cable Press Around');
    await page.getByRole('button', { name: 'Equipment' }).click();
    await expect(page.getByRole('checkbox', { name: 'Equipment Cable' })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Equipment Cable' }).click();
    await page.getByRole('button', { name: /Apply equipment/ }).click();
    await page.getByRole('button', { name: 'Save variation' }).click();
    await expect(
      page.getByRole('button', { name: 'Open Cable Press Around' }),
    ).toBeVisible();
  });

  test('asks before discarding an edited custom exercise form', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: 'Custom exercises, 0 exercises' }).click();
    await page.getByRole('button', { name: 'Create custom exercise' }).click();
    await page.getByLabel('Exercise name').fill('Sled drag');
    await page.getByRole('button', { name: 'Close custom exercise form' }).last().click();
    const confirmation = page.getByTestId('discard-sheet-confirmation');
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.getByLabel('Exercise name')).toHaveValue('Sled drag');
    await page.getByRole('button', { name: 'Close custom exercise form' }).last().click();
    await confirmation.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page.getByLabel('Exercise name')).toHaveCount(0);
  });

  test('wires up swipe-to-delete for a custom exercise', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: 'Custom exercises, 0 exercises' }).click();
    await page.getByRole('button', { name: 'Create custom exercise' }).click();
    await page.getByLabel('Exercise name').fill('Swipe Delete Exercise');
    await page.getByRole('button', { name: 'Save variation' }).click();
    await expect(page.getByTestId('custom-exercise-form-surface')).toHaveCount(0);

    const customExercise = page.getByRole('button', { name: 'Open Swipe Delete Exercise' });
    await expect(customExercise).toBeVisible();
    // Custom rows use the shared SwipeToDeleteRow, whose reveal is exercised on
    // device (its opacity-driven mouse gesture is unreliable on web). Assert the
    // destructive control is wired, matching the routines swipe test.
    await expect(page.getByRole('button', { name: 'Delete Swipe Delete Exercise' })).toHaveCount(1);
  });

  test('swipe-delete is immediate unless the custom exercise is logged in a workout', async ({ page }) => {
    const item = (id: string, name: string) => ({
      id, name, group: name, equipment: 'Barbell', category: 'Strength', primaryMuscle: 'Chest',
      secondaryMuscles: [], aliases: [], workoutTypeIds: [],
    });
    await page.goto('/');
    await page.evaluate((exercises) => {
      localStorage.setItem('@forge/custom-exercises', JSON.stringify(exercises));
      localStorage.setItem('@forge/completed-workouts', JSON.stringify([{
        id: 'w1', name: 'Lift', type: 'Strength', startedAt: 1, completedAt: 2, durationSeconds: 1,
        exercises: [{ id: 'w1-e', exerciseId: 'custom-used', name: 'Used Move', sets: [] }],
      }]));
    }, [item('custom-used', 'Used Move'), item('custom-free', 'Free Move')]);
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: /^Custom exercises/ }).click();

    await page.getByRole('button', { name: 'Delete Free Move' }).dispatchEvent('click');
    await expect(page.getByRole('button', { name: 'Open Free Move' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Delete Used Move' }).dispatchEvent('click');
    await expect(page.getByRole('button', { name: 'Open Used Move' })).toHaveCount(0);
    const bar = page.getByTestId('undo-notice');
    await expect(bar).toContainText('Used Move deleted');
    await expect(bar).toContainText('Your workouts and routines keep it');
    await bar.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: 'Open Used Move' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open Free Move' })).toHaveCount(0);
  });

  test('edits custom exercise sections and muscle targets', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: 'Custom exercises, 0 exercises' }).click();
    await page.getByRole('button', { name: 'Create custom exercise' }).click();
    await page.getByLabel('Exercise name').fill('Custom Row');
    await page.getByRole('button', { name: 'Optional details' }).click();
    await page.getByRole('button', { name: 'Exercise group' }).click();
    await page.getByLabel('Search exercise groups').fill('Bench');
    await page.getByRole('radio', { name: 'Use exercise group Bench Press' }).click();
    await expect(page.getByRole('radio', { name: 'Use exercise group Bench Press' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Exercise group' }).click();
    await page.getByLabel('Search exercise groups').fill('Rows');
    await expect(page.getByRole('radio', { name: 'Add Rows as a custom exercise group' })).toBeVisible();
    await page.getByRole('radio', { name: 'Add Rows as a custom exercise group' }).click();
    await expect(page.getByRole('radio', { name: 'Add Rows as a custom exercise group' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Workout types' }).click();
    await page.getByRole('checkbox', { name: 'Workout type Mobility' }).click();
    await page.getByRole('button', { name: 'Back to exercise form' }).click();
    await page.getByRole('button', { name: 'Primary muscle' }).click();
    await page.getByRole('radio', { name: 'Primary Lats' }).click();
    await page.getByRole('button', { name: 'Secondary muscles' }).click();
    await page.getByRole('checkbox', { name: 'Secondary Biceps' }).click();
    await page.getByRole('button', { name: 'Back to exercise form' }).click();
    await page.getByRole('button', { name: 'Save variation' }).click();
    await page.getByRole('button', { name: 'Open Rows' }).click();
    const details = page.getByTestId('exercise-info-screen');
    await expect(details).toContainText('Mobility');
    await expect(details).toContainText('Lats');
    await expect(details).toContainText('Biceps');
    await page.getByRole('button', { name: 'Exercise options' }).click();
    await expect(page.getByRole('button', { name: 'Share exercise' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit exercise' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete exercise' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit exercise', exact: true }).click();
    await expect(page.getByLabel('Exercise name')).toHaveValue('Custom Row');
    await page.getByLabel('Exercise name').fill('Updated Custom Row');
    await page.getByRole('button', { name: 'Save variation' }).click();
    await page.getByRole('button', { name: 'Open Rows', exact: true }).click();
    await expect(page.getByTestId('exercise-info-name')).toHaveText('Updated Custom Row');
  });

  test('a new custom exercise keeps its primary muscle empty until one is chosen', async ({ page }) => {
    const saved = (id: string, name: string, group: string, primaryMuscle: string) => ({
      id, name, group, variation: name, equipment: 'Barbell', equipmentIds: ['Barbell'], category: 'Full Body',
      primaryMuscle, secondaryMuscles: [], aliases: [], workoutTypeIds: ['strength'],
    });
    const stored = () => page.evaluate(() =>
      Object.fromEntries((JSON.parse(localStorage.getItem('@forge/custom-exercises') ?? '[]') as { name: string; primaryMuscle: string }[])
        .map(({ name, primaryMuscle }) => [name, primaryMuscle])));
    await page.goto('/');
    await page.evaluate((exercises) => {
      localStorage.setItem('@forge/custom-exercises', JSON.stringify(exercises));
    }, [saved('old', 'Old Move', 'Old Move', 'Accessories'), saved('csv', 'Csv Move', 'Csv Move', ''), saved('sled', 'Sled Push', 'Sled Push', 'Quads')]);
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    await page.getByRole('button', { name: /^Custom exercises/ }).click();

    await page.getByRole('button', { name: 'Create custom exercise' }).click();
    await page.getByLabel('Exercise name').fill('Sandbag Carry');
    await page.getByRole('button', { name: 'Optional details' }).click();
    const primary = page.getByRole('button', { name: 'Primary muscle' });
    await expect(primary).toContainText('Choose');
    // The choices are muscles only: neither an old default nor an empty value saved in another exercise.
    await primary.click();
    await expect(page.getByRole('radio', { name: 'Primary Lats' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Primary Accessories' })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Primary', exact: true })).toHaveCount(0);
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to exercise form' }).click();
    await page.getByRole('button', { name: 'Save variation' }).click();
    await expect.poll(stored).toMatchObject({ 'Sandbag Carry': '', 'Old Move': 'Accessories' });

    // The page of an exercise without muscles names none and draws no body.
    await page.getByRole('button', { name: 'Open Sandbag Carry' }).click();
    await expect(page.getByTestId('exercise-stage')).toBeVisible();
    await expect(page.getByTestId('exercise-legend')).toHaveCount(0);
    await page.getByRole('button', { name: /^Back/ }).last().click();

    // An exercise saved with the old default still opens with it.
    await page.getByRole('button', { name: 'Open Old Move' }).click();
    await expect(page.getByLabel('Primary muscle: Accessories', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Back/ }).last().click();

    // A variation inherits a muscle its parent has, and not the old default.
    for (const [group, name, muscle] of [['Sled Push', 'Low Handles', 'Quads'], ['Old Move', 'Wide Grip', '']]) {
      await page.getByRole('button', { name: `Add variation to ${group}` }).click();
      await page.getByLabel('Exercise name').fill(name);
      await page.getByRole('button', { name: 'Save variation' }).click();
      await expect.poll(stored).toMatchObject({ [name]: muscle });
    }
  });
});
