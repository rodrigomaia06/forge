import { expect, test, type Page } from '@playwright/test';
import { addBarbellBenchPressFromPicker, startBlankWorkout } from '../support/workoutFlow';

/** Press timing, the busy button, the delayed list spinner and the even rest bar. */
async function freeze(page: Page): Promise<void> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
}

test.describe('control feedback', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.use.isMobile !== true, 'Phone profiles only.');
  });

  test('a press settles in 120 ms and releases in 160 ms', async ({ page }) => {
    await page.clock.install();
    await startBlankWorkout(page);
    const button = page.getByRole('button', { name: 'Add exercise', exact: true });
    await page.clock.runFor(600);
    await freeze(page);
    const scale = () => button.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
    /** Milliseconds from the first moved frame until the scale stops changing. */
    const settle = async () => {
      const values = [await scale()];
      for (let frame = 0; frame < 60; frame += 1) {
        await page.clock.runFor(8);
        values.push(await scale());
      }
      const first = values.findIndex((value) => value !== values[0]);
      const last = values.findIndex((value) => value === values[values.length - 1]);
      return (last - first) * 8;
    };
    const bounds = (await button.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    const pressed = await settle();
    await page.mouse.up();
    const released = await settle();
    expect(pressed).toBeGreaterThanOrEqual(72);
    expect(pressed).toBeLessThanOrEqual(128);
    expect(released).toBeGreaterThanOrEqual(120);
    expect(released).toBeLessThanOrEqual(168);
    expect(released - pressed).toBeGreaterThanOrEqual(24);
  });

  test('a busy button keeps its size under the spinner and its name', async ({ page }) => {
    // A routine with every set done finishes straight from the header, without the review.
    const exercise = {
      id: 'block',
      exerciseId: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      sets: [{ id: 'set', weight: '60', reps: '8', completed: true }],
    };
    const routine = { id: 'routine', name: 'Push', type: 'Strength', createdAt: 1, updatedAt: 1, exercises: [exercise] };
    await page.addInitScript(
      ({ workout, plans }) => {
        localStorage.setItem('@forge/active-workout', JSON.stringify(workout));
        localStorage.setItem('@forge/plans-v1', JSON.stringify(plans));
      },
      {
        workout: { ...routine, id: 'live', routineId: 'routine', startedAt: Date.now() - 90000, completedAt: null },
        plans: { plans: [], standaloneRoutines: [routine] },
      },
    );
    await page.goto('/');
    const finish = page.getByRole('button', { name: 'Finish workout', exact: true });
    const idle = (await finish.boundingBox())!;
    // Hold the finish write open, so the button stays busy.
    await page.evaluate(() => {
      const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key: string) {
        if (key !== '@forge/plans-v1') return read.call(this, key);
        return { then: () => undefined } as unknown as string;
      };
    });
    await finish.click();
    await expect(finish).toHaveAttribute('aria-busy', 'true');
    const spinner = finish.getByRole('progressbar');
    await expect(spinner).toBeVisible();
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await finish.boundingBox())!.width).toBeCloseTo(idle.width, 1);
    expect((await finish.boundingBox())!.height).toBeCloseTo(idle.height, 1);
    // The content stays in place, faded out, with the spinner centred over it.
    const icon = finish.locator('svg').first().locator('xpath=ancestor::div[contains(@style,"opacity")][1]');
    await expect(icon).toHaveCSS('opacity', '0');
    const wheel = (await spinner.boundingBox())!;
    expect(wheel.x + wheel.width / 2).toBeCloseTo(idle.x + idle.width / 2, 0);
  });

  test('a list spinner waits 150 ms', async ({ page }) => {
    await page.clock.install();
    await page.goto('/');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Exercises' }).click();
    const category = page.getByRole('button', { name: /^Strength, / });
    await expect(category).toBeVisible();
    await page.clock.runFor(600);
    await freeze(page);
    // Keep the list from becoming ready: frames arrive a second late.
    await page.evaluate(() => {
      window.requestAnimationFrame = (frame) => window.setTimeout(() => frame(performance.now()), 1000);
    });
    await category.click();
    const loading = page.getByTestId('exercise-browser-loading');
    await page.clock.runFor(16);
    await expect(loading).toBeAttached();
    await page.clock.runFor(84);
    await expect(loading.getByRole('progressbar')).toHaveCount(0);
    await page.clock.runFor(100);
    await expect(loading.getByRole('progressbar')).toHaveCount(1);
  });

  test('the rest bar empties evenly and stays on the clock', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-10-06T12:00:00Z') });
    await startBlankWorkout(page);
    await page.getByRole('button', { name: 'Start rest timer' }).click();
    await page.getByRole('button', { name: 'Start rest timer', exact: true }).last().click();
    const track = page.getByTestId('rest-timer-progress-track');
    const fill = page.getByTestId('rest-timer-progress-fill');
    await expect(fill).toBeVisible();
    await page.clock.runFor(1000);
    await freeze(page);
    const share = async () => (await fill.boundingBox())!.width / (await track.boundingBox())!.width;
    /** The bar against the saved end time, on the page's own clock. */
    const expectOnClock = async (duration: number) => {
      const { endAt, now } = await page.evaluate(() => ({
        endAt: JSON.parse(localStorage.getItem('@forge/rest-timer-v1')!).endAt as number,
        now: Date.now(),
      }));
      expect(Math.abs((await share()) - (endAt - now) / 1000 / duration)).toBeLessThan(0.004);
    };
    // Several distinct, falling widths inside one second: continuous, not a step per second.
    const widths: number[] = [];
    for (let frame = 0; frame < 5; frame += 1) {
      await page.clock.runFor(100);
      widths.push((await fill.boundingBox())!.width);
    }
    for (let frame = 1; frame < widths.length; frame += 1) expect(widths[frame]).toBeLessThan(widths[frame - 1]);
    await expectOnClock(90);
    // Time passing without frames, as in the background.
    await page.clock.fastForward(40_000);
    await page.clock.runFor(100);
    await expectOnClock(90);
    await page.getByRole('button', { name: 'Increase rest by 10 seconds' }).click();
    await page.clock.runFor(100);
    await expectOnClock(100);
    await page.getByRole('button', { name: 'Decrease rest by 10 seconds' }).click();
    await page.clock.runFor(100);
    await expectOnClock(90);
    await page.clock.fastForward(90_000);
    await page.clock.runFor(100);
    expect(await share()).toBe(0);
  });
});
