import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

/**
 * The (i) balloon, on the Dashboard's suggested workout and every Settings explanation the web build reaches (the
 * Backups section and Manage backups are native only). `BALLOON_OUT` also saves a capture of each open balloon.
 */
test.skip(({ isMobile }) => !isMobile, 'The balloon is measured on the phone profiles.');

const day = 86_400_000;
async function seed(page: Page, appearance: 'dark' | 'light') {
  await page.addInitScript(
    ({ appearance, day }) => {
      const routines = ['Push', 'Pull', 'Legs'].map((name) => ({
        id: name, name, type: 'Strength', exercises: [], createdAt: 0, updatedAt: 0,
      }));
      localStorage.setItem('@forge/settings-preferences', JSON.stringify({ appearance, logsEnabled: true }));
      localStorage.setItem('@forge/plans-v1', JSON.stringify({
        plans: [{ id: 'p1', name: 'PPL', createdAt: 0, updatedAt: 0, routines }], standaloneRoutines: [],
      }));
      localStorage.setItem('@forge/completed-workouts', JSON.stringify(Array.from({ length: 13 }, (_, i) => {
        const completedAt = Date.now() - (26 - i * 2) * day;
        const routineId = routines[i % 3].id;
        return {
          id: `s${i}`, name: routineId, type: 'Strength', planId: 'p1', routineId,
          startedAt: completedAt - 3600_000, completedAt, durationSeconds: 3600, note: '', exercises: [],
        };
      })));
    },
    { appearance, day },
  );
}

const balloon = (page: Page) => page.getByTestId('forge-balloon');
const infoButtons = (page: Page) => page.getByTestId('forge-info-button').filter({ visible: true });

async function opened(page: Page) {
  await expect(balloon(page)).toHaveCSS('opacity', '1');
  await page.waitForTimeout(50);
}

/** The balloon's box, its longest line and the paragraph's line count, as drawn. */
const drawnLines = (page: Page) =>
  page.getByTestId('forge-balloon-box').evaluate((box) => {
    const edge = box.getBoundingClientRect();
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const rects: DOMRect[] = [];
    // Word by word: the space a wrapped line ends in has a box that no one sees.
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const word of node.textContent!.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        rects.push(...Array.from(range.getClientRects()));
      }
    }
    return {
      lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
      left: Math.min(...rects.map((rect) => rect.left)) - edge.left,
      right: edge.right - Math.max(...rects.map((rect) => rect.right)),
    };
  });

/** The geometry the owner asked for, whichever side it opens on. */
async function expectPlaced(page: Page, button: Locator, side: 'below' | 'above' | 'either' = 'either') {
  await opened(page);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const viewport = page.viewportSize()!;
  const i = (await button.boundingBox())!;
  const box = (await page.getByTestId('forge-balloon-box').boundingBox())!;
  const arrow = (await page.getByTestId('forge-balloon-arrow').boundingBox())!;
  const text = await drawnLines(page);
  // Hugs the longest line: the same padding on both sides, 13 as the native scale is 1 on the web.
  expect(Math.abs(text.left - 13), `left padding ${text.left}`).toBeLessThanOrEqual(0.5);
  expect(text.right, `right padding ${text.right}`).toBeGreaterThanOrEqual(12.5);
  expect(text.right, `right padding ${text.right}`).toBeLessThanOrEqual(15);
  expect(box.width).toBeLessThanOrEqual(290.5);
  expect(box.x).toBeGreaterThanOrEqual(19.5);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 19.5);
  // Hung from the button: the right edge 8 past it, or at the page margin.
  const edge = Math.min(i.x + i.width + 8, viewport.width - 20);
  expect(Math.abs(box.x + box.width - edge), 'right edge').toBeLessThanOrEqual(0.5);
  expect(Math.abs(arrow.x + arrow.width / 2 - (i.x + i.width / 2)), 'tip on the centre').toBeLessThanOrEqual(0.5);
  const below = box.y > i.y;
  if (side !== 'either') expect(below ? 'below' : 'above').toBe(side);
  // The box is 10 from the button, and the arrow sits inside that gap without touching it.
  const offset = below ? box.y - (i.y + i.height) : i.y - (box.y + box.height);
  expect(Math.abs(offset - 10), `offset ${offset}`).toBeLessThanOrEqual(0.5);
  const gap = below ? arrow.y - (i.y + i.height) : i.y - (arrow.y + arrow.height);
  expect(gap, 'gap').toBeGreaterThanOrEqual(3);
  expect(gap, 'gap').toBeLessThanOrEqual(4.5);
  // The arrow starts on the straight edge, clear of the rounded corners.
  expect(arrow.x).toBeGreaterThanOrEqual(box.x + 12 - 0.5);
  expect(arrow.x + arrow.width).toBeLessThanOrEqual(box.x + box.width - 12 + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  // Only the tabs have the dock; the Settings screens are pushed over it.
  const dock = page.getByRole('tab').filter({ visible: true }).first();
  if (await dock.count()) expect(box.y + box.height, 'above the dock').toBeLessThanOrEqual((await dock.boundingBox())!.y);
  // On the Dashboard a one-line reason ends above the Start button, and never shares its fill.
  const start = page.getByRole('button', { name: /Pull/ }).filter({ visible: true });
  if (await start.count()) {
    if (text.lines === 1) expect(box.y + box.height, 'above Start workout').toBeLessThanOrEqual((await start.boundingBox())!.y);
    const fill = (locator: Locator) => locator.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(await fill(page.getByTestId('forge-balloon-box'))).not.toBe(await fill(start));
  }
  test.info().annotations.push({
    type: 'balloon',
    description: `w=${box.width.toFixed(1)} left=${box.x.toFixed(1)} right=${(viewport.width - box.x - box.width).toFixed(1)} tip=${(arrow.x + arrow.width / 2 - i.x - i.width / 2).toFixed(2)} gap=${gap.toFixed(1)} lines=${text.lines} h=${box.height.toFixed(0)}`,
  });
  console.log(`BALLOON ${test.info().project.name} ${test.info().titlePath.slice(1).join(' ')} ${test.info().annotations.at(-1)!.description}`);
}

async function capture(page: Page, info: TestInfo, name: string) {
  const out = process.env.BALLOON_OUT;
  await page.screenshot({
    animations: 'disabled',
    path: out ? `${out}/${name}-${info.project.name}.png` : info.outputPath(`${name}.png`),
  });
}

/** Opens, measures and closes every (i) on the screen, top to bottom. */
async function checkScreen(page: Page, info: TestInfo, name: string, suffix: string, expected: number) {
  const buttons = infoButtons(page);
  await expect(buttons).toHaveCount(expected);
  for (let index = 0; index < expected; index += 1) {
    const button = buttons.nth(index);
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    await button.click();
    await expectPlaced(page, button);
    await capture(page, info, `${name}-${index + 1}-${suffix}`);
    await button.click();
    await expect(balloon(page)).toHaveCount(0);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  }
}

const tab = (page: Page, index: number) => page.getByRole('tab').nth(index);
const settingsTab = (page: Page) => page.getByRole('tab').last();

const LANGUAGES = [
  { lang: 'en', locale: 'en-US', general: 'General', backups: 'Backup & export', logs: 'Logs' },
  { lang: 'de', locale: 'de-DE', general: 'Allgemein', backups: 'Backup & Export', logs: 'Protokolle' },
  { lang: 'ru', locale: 'ru-RU', general: 'Основные', backups: 'Копии и экспорт', logs: 'Журнал' },
] as const;

for (const { lang, locale, ...rows } of LANGUAGES) {
  for (const appearance of ['dark', 'light'] as const) {
    test.describe(`${lang} ${appearance}`, () => {
      test.use({ locale });
      const suffix = `${appearance}-${lang}`;
      test.beforeEach(({ page }) => seed(page, appearance));

      test('Dashboard', async ({ page }, info) => {
        await page.goto('/');
        await checkScreen(page, info, 'dashboard', suffix, 1);
      });

      for (const [screen, count] of [['general', 5], ['backups', 1], ['logs', 1]] as const) {
        test(`Settings ${screen}`, async ({ page }, info) => {
          await page.goto('/');
          await settingsTab(page).click();
          await page.getByRole('button', { name: rows[screen], exact: true }).click();
          await checkScreen(page, info, screen, suffix, count);
        });
      }
    });
  }
}

test.describe('behaviour', () => {
  test.beforeEach(({ page }) => seed(page, 'dark'));
  const general = async (page: Page) => {
    await page.goto('/');
    await settingsTab(page).click();
    await page.getByRole('button', { name: 'General', exact: true }).click();
    await expect(infoButtons(page)).toHaveCount(5);
  };

  test('a tap outside only closes; Escape and a window change close', async ({ page }) => {
    await page.goto('/');
    const button = infoButtons(page).first();
    const reason = page.getByText('You usually do Pull after Push.', { exact: true });
    await expect(reason).toHaveCount(0);
    await button.click();
    await expect(reason).toBeVisible();
    await opened(page);
    await expect(page.getByTestId('forge-balloon-box')).toBeFocused();

    // The button under the tap is not pressed.
    const start = page.getByRole('button', { name: 'Start Pull' });
    const target = (await start.boundingBox())!;
    await page.mouse.click(target.x + 8, target.y + target.height - 4);
    await expect(balloon(page)).toHaveCount(0);
    await expect(tab(page, 0)).toHaveAttribute('aria-selected', 'true');
    await expect(button).toBeFocused();

    await button.click();
    await opened(page);
    await page.keyboard.press('Escape');
    await expect(balloon(page)).toHaveCount(0);
    await expect(button).toBeFocused();

    await button.click();
    await opened(page);
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: viewport.width, height: viewport.height - 40 });
    await expect(balloon(page)).toHaveCount(0);
  });

  test('scrolling closes it and scrolls, and only one is open', async ({ page }) => {
    await general(page);
    const [first, second] = [infoButtons(page).nth(0), infoButtons(page).nth(1)];
    await first.click();
    await opened(page);
    // The first tap on another (i) only closes.
    await page.getByRole('button', { name: 'Back to Settings' }).click();
    await expect(balloon(page)).toHaveCount(0);
    await expect(infoButtons(page)).toHaveCount(5);
    await second.click();
    await expect(balloon(page)).toHaveCount(1);
    await opened(page);
    const scroller = page.getByTestId('general-settings-scroll');
    await scroller.evaluate((node) => { node.scrollTop += 60; });
    await expect(balloon(page)).toHaveCount(0);
    expect(await scroller.evaluate((node) => node.scrollTop)).toBe(60);
  });

  test('opens above when there is no room below', async ({ page }, info) => {
    await general(page);
    const button = infoButtons(page).nth(4);
    await page.getByTestId('general-settings-scroll').evaluate((node, y) => {
      const target = node.querySelectorAll('[data-testid="forge-info-button"]')[4];
      node.scrollTop += target.getBoundingClientRect().y - y;
    }, page.viewportSize()!.height - 70);
    await page.waitForTimeout(100);
    await button.click();
    await expectPlaced(page, button, 'above');
    await capture(page, info, 'general-above-dark-en');
  });
});
