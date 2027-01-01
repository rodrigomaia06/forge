import { expect, test, type Page } from '@playwright/test';

import { de } from '../../../src/i18n/de';
import { en } from '../../../src/i18n/en';
import type { Messages } from '../../../src/i18n/messages';
import { ru } from '../../../src/i18n/ru';

const storage = (page: Page) =>
  page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort(([a], [b]) => a.localeCompare(b))));

/** The button with something to lose in storage, and the point at its middle. */
async function open(page: Page, t: Messages = en) {
  await page.goto('/');
  await page.getByRole('tab', { name: t.common.settings }).click();
  await page.getByRole('button', { name: t.settings.backupExport }).click();
  await page.evaluate(() => localStorage.setItem('@forge/csv-exercise-mappings-v1', '{}'));
  const button = page.getByTestId('delete-all-data-hold');
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeVisible();
  await page.waitForTimeout(400);
  const box = (await button.boundingBox())!;
  return { button, box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const marker = (page: Page) => page.evaluate(() => localStorage.getItem('@forge/csv-exercise-mappings-v1'));
const done = (page: Page) => page.getByTestId('delete-all-data-complete');
const fillWidth = async (page: Page) => (await page.getByTestId('delete-all-data-hold-fill').boundingBox())?.width ?? 0;

test.describe('Delete all data is a press and hold', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.use.isMobile !== true, 'Phone layouts.');
  });

  test('a tap says to hold, and releasing early changes nothing', async ({ page }) => {
    const { button, x, y } = await open(page);
    const before = await storage(page);
    const height = (await button.boundingBox())!.height;

    await page.mouse.click(x, y);
    await expect(button).toContainText('Hold to delete');
    expect((await button.boundingBox())!.height).toBe(height);
    await expect(button).toContainText('Delete all data', { timeout: 4000 });

    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(button).toContainText('Keep holding to delete all data');
    await page.waitForTimeout(600);
    expect(await fillWidth(page)).toBeGreaterThan(40);
    expect((await button.boundingBox())!.height).toBe(height);
    await page.mouse.up();
    await expect.poll(() => fillWidth(page)).toBe(0);
    await page.waitForTimeout(1500);
    expect(await storage(page)).toBe(before);
    await expect(done(page)).toHaveCount(0);
    await expect(page.getByTestId('delete-all-data-confirmation')).toHaveCount(0);
  });

  for (const [language, t] of Object.entries({ en, de, ru })) {
    test(`is as tall as Button, also while the longer label shows (${language})`, async ({ page }) => {
      await page.addInitScript(
        (value) => localStorage.setItem('@forge/settings-preferences', JSON.stringify({ interfaceLanguage: value })),
        language,
      );
      const { button, x, y } = await open(page, t);
      expect((await button.boundingBox())!.height).toBe(44);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect(button).toContainText(t.dataTransfer.keepHoldingDelete);
      expect((await button.boundingBox())!.height).toBe(44);
      await page.mouse.up();
    });
  }

  test('sliding off cancels, even after coming back; a small drift does not', async ({ page }) => {
    const { button, box, x, y } = await open(page);
    const before = await storage(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(400);
    await page.mouse.move(x, box.y - 60, { steps: 4 });
    await page.mouse.move(x, y, { steps: 4 });
    await page.waitForTimeout(1800);
    await page.mouse.up();
    expect(await storage(page)).toBe(before);
    await expect(button).toContainText('Delete all data');

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y + 6, { steps: 3 });
    await expect(done(page)).toBeVisible({ timeout: 5000 });
    await page.mouse.up();
  });

  test('the app leaving the front cancels', async ({ page }) => {
    const { x, y } = await open(page);
    const before = await storage(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(1800);
    await page.mouse.up();
    expect(await storage(page)).toBe(before);
  });

  test('a full hold deletes everything, once', async ({ page }) => {
    const { x, y } = await open(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(done(page)).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(1800);
    await page.mouse.up();
    expect(await marker(page)).toBeNull();
    await expect(done(page)).toHaveCount(1);
    // The finger that never lifted did not start a second round: the button is empty and the bar goes.
    await expect.poll(() => fillWidth(page)).toBe(0);
    await expect(done(page)).toBeHidden({ timeout: 8000 });
  });

  test('the keyboard asks with the decision card, which deletes', async ({ page }) => {
    const { button } = await open(page);
    const confirmation = page.getByTestId('delete-all-data-confirmation');
    await button.press('Space');
    await confirmation.getByRole('button', { name: 'Keep data' }).click();
    await expect(confirmation).toBeHidden();
    expect(await marker(page)).toBe('{}');
    await button.press('Enter');
    await confirmation.getByRole('button', { name: 'Delete all data' }).click();
    await expect(done(page)).toBeVisible();
    expect(await marker(page)).toBeNull();
  });

  test('a finger holds it, and a scroll taking over cancels', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Real touch input needs the Chrome debugging protocol.');
    const { button, x, y } = await open(page);
    const before = await storage(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', px = x, py = y) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] });

    await touch('touchStart');
    await touch('touchEnd');
    await expect(button).toContainText('Hold to delete');

    await touch('touchStart');
    await page.waitForTimeout(700);
    await touch('touchEnd');
    await page.waitForTimeout(1500);
    expect(await storage(page)).toBe(before);

    // A short window makes the page scroll.
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const box = (await button.boundingBox())!;
    // A drag upwards that the page answers by scrolling, with the finger then kept down for longer than a hold.
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touch('touchStart', from.x, from.y);
    for (let step = 1; step <= 9; step += 1) {
      await touch('touchMove', from.x, from.y - step * 12);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(1900);
    await touch('touchEnd');
    await page.waitForTimeout(600);
    expect((await button.boundingBox())!.y, 'the page scrolled').toBeLessThan(box.y - 30);
    expect(await storage(page)).toBe(before);

    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const again = (await button.boundingBox())!;
    const at = { x: again.x + again.width / 2, y: again.y + again.height / 2 };
    await touch('touchStart', at.x, at.y);
    await touch('touchMove', at.x + 4, at.y + 3);
    await expect(done(page)).toBeVisible({ timeout: 5000 });
    await touch('touchEnd');
    expect(await marker(page)).toBeNull();
  });
});
