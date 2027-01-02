import { expect, test, type Locator, type Page } from '@playwright/test';

/** Switch thumb and selection pills: the front edge arrives first, sampled on a controlled clock. */
type Box = { x: number; y: number; width: number; height: number };

const box = async (target: Locator): Promise<Box> => (await target.boundingBox())!;

async function open(page: Page): Promise<void> {
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Settings' })).toBeVisible();
}

/** Freeze time, so only `runFor` moves the animations. */
async function freeze(page: Page): Promise<void> {
  await page.clock.runFor(600);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
}

async function sample(page: Page, target: Locator, frames = 24): Promise<Box[]> {
  const boxes: Box[] = [];
  for (let frame = 0; frame < frames; frame += 1) {
    await page.clock.runFor(16);
    boxes.push(await box(target));
  }
  return boxes;
}

/** Asserts the leading edge lands before the trailing one and neither leaves the travelled span. */
function expectFrontFirst(before: Box, boxes: Box[]): { stretch: number } {
  const after = boxes[boxes.length - 1];
  const forward = after.x > before.x;
  const left = (rect: Box) => rect.x;
  const right = (rect: Box) => rect.x + rect.width;
  const [front, back] = forward ? [right, left] : [left, right];
  const arrival = (edge: (rect: Box) => number) =>
    boxes.findIndex((rect) => Math.abs(edge(rect) - edge(after)) < 0.5);
  expect(arrival(front)).toBeLessThan(arrival(back));
  for (const rect of boxes) {
    expect(left(rect)).toBeGreaterThanOrEqual(Math.min(left(before), left(after)) - 0.1);
    expect(right(rect)).toBeLessThanOrEqual(Math.max(right(before), right(after)) + 0.1);
  }
  return { stretch: Math.max(...boxes.map((rect) => rect.width)) - Math.max(before.width, after.width) };
}

test.describe('stretching selection shapes', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.use.isMobile !== true, 'Phone profiles only.');
  });

  async function openGeneral(page: Page) {
    await open(page);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'General' }).click();
    const row = page.getByRole('switch').first();
    await expect(row).toBeVisible();
    return { row, thumb: row.getByTestId('forge-switch-thumb') };
  }

  /** The thumb's offset in its track and its width. */
  async function thumbShape(thumb: Locator) {
    const [track, rect] = [await box(thumb.locator('..')), await box(thumb)];
    return { left: rect.x - track.x, right: track.x + track.width - rect.x - rect.width, width: rect.width };
  }

  test('the switch thumb stretches 4 to 6 pt, inside its track', async ({ page }) => {
    const { row, thumb } = await openGeneral(page);
    await freeze(page);
    for (let toggle = 0; toggle < 2; toggle += 1) {
      const before = await box(thumb);
      await row.click();
      const { stretch } = expectFrontFirst(before, await sample(page, thumb));
      expect(stretch).toBeGreaterThanOrEqual(3.5);
      expect(stretch).toBeLessThanOrEqual(6);
      expect((await box(thumb)).width).toBeCloseTo(24, 1);
    }
  });

  test('a switch tapped back mid-move stays in the track and ends right', async ({ page }) => {
    const { row, thumb } = await openGeneral(page);
    await freeze(page);
    const start = await thumbShape(thumb);
    for (let tap = 0; tap < 4; tap += 1) {
      await row.click();
      for (let frame = 0; frame < 4; frame += 1) {
        await page.clock.runFor(16);
        const shape = await thumbShape(thumb);
        expect(shape.left).toBeGreaterThanOrEqual(1.9);
        expect(shape.right).toBeGreaterThanOrEqual(1.9);
        expect(shape.width).toBeGreaterThanOrEqual(23.9);
        expect(shape.width).toBeLessThanOrEqual(30);
      }
    }
    await page.clock.runFor(400);
    const end = await thumbShape(thumb);
    expect(end.left).toBeCloseTo(start.left, 1);
    expect(end.width).toBeCloseTo(24, 1);
  });

  test('the icon and labelled segmented pills lead with their front edge', async ({ page }) => {
    await openGeneral(page);
    const appearance = page.getByRole('radiogroup', { name: 'Appearance' });
    const ring = appearance.getByTestId('forge-segmented-indicator');
    await freeze(page);
    for (const name of ['Dark', 'System']) {
      const before = await box(ring);
      await appearance.getByRole('radio', { name }).click();
      expectFrontFirst(before, await sample(page, ring));
      expect((await box(ring)).width).toBeCloseTo(44, 1);
      expect((await box(ring)).x).toBeCloseTo((await box(appearance.getByRole('radio', { name }))).x, 0);
    }

    await page.clock.resume();
    await page.getByRole('button', { name: 'Back to Settings' }).click();
    await page.getByRole('button', { name: 'Muscle heatmap' }).click();
    await page.getByRole('button', { name: 'Edit view' }).click();
    const radios = page.getByRole('radiogroup', { name: 'Trend period' }).getByRole('radio');
    const pill = page.getByRole('radiogroup', { name: 'Trend period' }).getByTestId('forge-segmented-label-indicator');
    await freeze(page);
    const checked = (await radios.first().getAttribute('aria-checked')) === 'true';
    const first = checked ? radios.last() : radios.first();
    const before = await box(pill);
    await first.click();
    expectFrontFirst(before, await sample(page, pill));
    const segment = await box(first);
    expect((await box(pill)).x).toBeCloseTo(segment.x, 0);
    expect((await box(pill)).width).toBeCloseTo(segment.width, 0);
  });

  test('the dock pill leads with its front edge and follows a dragging finger whole', async ({ page }) => {
    await open(page);
    await freeze(page);
    const pill = page.getByTestId('dashboard-nav-selection-pill');
    const resting = await box(pill);
    const settings = page.getByRole('tab', { name: 'Settings' });
    await settings.click();
    const { stretch } = expectFrontFirst(resting, await sample(page, pill));
    expect(stretch).toBeGreaterThan(10);
    const landed = await box(pill);
    expect(landed.width).toBeCloseTo(resting.width, 1);
    const target = await box(settings);
    expect(landed.x + landed.width / 2).toBeCloseTo(target.x + target.width / 2, 0);

    // Drag to History from the dock's own margin, above the tabs, so no tab receives the press
    // (the web would click the pressed tab again on release). The pill never stretches.
    const history = await box(page.getByRole('tab', { name: 'History' }));
    const y = (await box(page.getByTestId('dashboard-dock-cylinder'))).y + 3;
    await page.mouse.move(target.x + target.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(history.x + history.width / 2, y, { steps: 6 });
    for (const rect of await sample(page, pill)) expect(rect.width).toBeLessThanOrEqual(resting.width * 1.13);
    await page.mouse.up();
    for (const rect of await sample(page, pill)) {
      expect(rect.width).toBeLessThanOrEqual(resting.width * 1.13);
      expect(Math.abs(rect.x + rect.width / 2 - history.x - history.width / 2)).toBeLessThan(3);
    }
    await expect(page.getByRole('tab', { name: 'Settings' })).toBeVisible();
    expect((await box(pill)).width).toBeCloseTo(resting.width, 1);
  });

  test('a dock tap reversed mid-move ends on the last tab', async ({ page }) => {
    await open(page);
    await freeze(page);
    const pill = page.getByTestId('dashboard-nav-selection-pill');
    const resting = await box(pill);
    const dock = await box(page.getByTestId('dashboard-dock-cylinder'));
    for (const name of ['Settings', 'Dashboard', 'Plans', 'Dashboard']) {
      await page.getByRole('tab', { name }).click({ force: true });
      for (const rect of await sample(page, pill, 4)) {
        expect(rect.x).toBeGreaterThanOrEqual(dock.x);
        expect(rect.x + rect.width).toBeLessThanOrEqual(dock.x + dock.width);
        expect(rect.width).toBeGreaterThanOrEqual(resting.width - 0.1);
      }
    }
    await page.clock.runFor(400);
    expect((await box(pill)).x).toBeCloseTo(resting.x, 1);
    expect((await box(pill)).width).toBeCloseTo(resting.width, 1);
  });

  test('Reduce Motion places the switch and the pills at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await freeze(page);
    await page.getByRole('tab', { name: 'Plans' }).click();
    await page.clock.runFor(32);
    const pill = await box(page.getByTestId('dashboard-nav-selection-pill'));
    const plans = await box(page.getByTestId('dashboard-nav-active'));
    expect(pill.x + pill.width / 2).toBeCloseTo(plans.x + plans.width / 2, 0);

    await page.clock.resume();
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'General' }).click();
    const row = page.getByRole('switch').first();
    const thumb = row.getByTestId('forge-switch-thumb');
    await expect(row).toBeVisible();
    await freeze(page);
    const start = await thumbShape(thumb);
    await row.click();
    await page.clock.runFor(32);
    const shape = await thumbShape(thumb);
    expect(shape.width).toBeCloseTo(24, 1);
    expect(shape.left).toBeCloseTo(start.right, 1);

    const appearance = page.getByRole('radiogroup', { name: 'Appearance' });
    await appearance.getByRole('radio', { name: 'Dark' }).click();
    await page.clock.runFor(32);
    const ring = await box(appearance.getByTestId('forge-segmented-indicator'));
    expect(ring.x).toBeCloseTo((await box(appearance.getByRole('radio', { name: 'Dark' }))).x, 0);
    expect(ring.width).toBeCloseTo(44, 1);

  });
});
