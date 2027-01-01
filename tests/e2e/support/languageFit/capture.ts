/**
 * Runs one state: seeds storage, then waits for a settled screen, walks its scroller, saves an image per position,
 * runs the fit check and, outside English, compares with the same state in English.
 */
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Language } from '../../../../src/i18n/languages';
import { translator } from '../../../../src/i18n/translate';
import { checkFit, compareWithEnglish, type Flag, type PageFit } from './fitCheck';
import { BROWSER_LOCALE, type FitTheme } from './options';
import { emptySeed, richSeed, SEEDED_NAMES, TIME_ZONE, TODAY, type Seed } from './seed';
import type { CaptureOptions, FitApp, FitState, OpenOptions } from './state';

/** Images at device scale 2 stay near 150 KB and halve cleanly to one image pixel per CSS pixel. */
export const fitContext = (lang: Language, theme: FitTheme) => ({
  locale: BROWSER_LOCALE[lang],
  timezoneId: TIME_ZONE,
  colorScheme: theme,
  deviceScaleFactor: 2,
});

export interface FitResult extends PageFit {
  state: string;
  area: string;
  lang: Language;
  theme: FitTheme;
  project: string;
  images: string[];
}

interface RunOptions {
  lang: Language;
  theme: FitTheme;
  project: string;
  /** Null: check only. */
  out: string | null;
  /** The English result of a capture, or null while this run is the English one. */
  english: ((name: string) => Promise<PageFit>) | null;
}

async function seedStorage(page: Page, seed: Seed, lang: Language, theme: FitTheme): Promise<void> {
  const entries: Record<string, string> = {
    '@forge/completed-workouts': JSON.stringify(seed.workouts),
    '@forge/active-workout': JSON.stringify(seed.activeWorkout),
    '@forge/plans-v1': JSON.stringify({ plans: seed.plans, standaloneRoutines: seed.standaloneRoutines }),
    '@forge/settings-preferences': JSON.stringify({
      ...seed.preferences,
      appearance: theme,
      interfaceLanguage: lang,
      exerciseLanguage: 'interface',
    }),
    ...(seed.layout ? { '@forge/dashboard-layout-v1': JSON.stringify(seed.layout) } : {}),
  };
  for (const [key, value] of Object.entries(seed.extra ?? {})) entries[key] = JSON.stringify(value);
  await page.addInitScript((values) => {
    if (sessionStorage.getItem('fit-seeded')) return;
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    sessionStorage.setItem('fit-seeded', '1');
  }, entries);
}

/**
 * Make `Date` start at `time` and run from there. Playwright's clock also replaces timers and frames or stops the
 * time, which left tab fades and animated selection pills half done.
 */
export async function startClockAt(page: Page, time: number): Promise<void> {
  await page.addInitScript((target) => {
    const RealDate = Date;
    const offset = target - RealDate.now();
    const now = () => RealDate.now() + offset;
    class ShiftedDate extends RealDate {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [now()]) as []));
      }
      static now() {
        return now();
      }
    }
    globalThis.Date = ShiftedDate as DateConstructor;
  }, time);
}

/** Fonts loaded, no spinner, and the same layout twice in a row. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  // Spinners only; the rest timer's countdown bar is content.
  const spinners = page.getByRole('progressbar').and(page.locator(':not([data-testid="rest-timer-progress-track"])'));
  await expect(spinners.filter({ visible: true })).toHaveCount(0);
  let previous = '';
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() =>
          [...document.querySelectorAll('body *')]
            .map((el) => {
              const rect = el.getBoundingClientRect();
              return `${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.width)},${Math.round(rect.height)},${getComputedStyle(el).opacity}`;
            })
            .join(';'),
        );
        const same = now === previous;
        previous = now;
        return same;
      },
      { intervals: [150], timeout: 8_000 },
    )
    .toBe(true);
}

/** Mark the tallest overflowing scroller of the topmost layer; false when everything already shows. */
function markScroller(): boolean {
  document.querySelector('[data-fit-scroller]')?.removeAttribute('data-fit-scroller');
  const dialogs = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')];
  const root = dialogs.filter((el) => !dialogs.some((other) => other !== el && other.contains(el))).pop() ?? document.body;
  let best: Element | null = null;
  for (const el of root.querySelectorAll('*')) {
    const style = getComputedStyle(el);
    if (!['auto', 'scroll'].includes(style.overflowY) || el.scrollHeight - el.clientHeight <= 8 || el.clientHeight < 120) continue;
    if (style.visibility !== 'visible' || !el.getBoundingClientRect().width) continue;
    // Inactive tabs stay mounted behind the active one.
    let behind = false;
    for (let node: Element | null = el; node; node = node.parentElement) behind ||= getComputedStyle(node).zIndex === '-1';
    if (behind) continue;
    if (!best || el.scrollHeight - el.clientHeight > best.scrollHeight - best.clientHeight) best = el;
  }
  best?.setAttribute('data-fit-scroller', '');
  return best !== null;
}

/**
 * Scroll on by one image; false at the end. The height is read again each time because lists render more rows as
 * they scroll. The overlap keeps anything up to 150 px tall whole in one image, above the dock.
 */
function scrollOn(): boolean {
  const scroller = document.querySelector('[data-fit-scroller]');
  if (!scroller || scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1) return false;
  scroller.scrollTop += Math.max(100, scroller.clientHeight - 170);
  return true;
}

export async function runState(page: Page, item: FitState, options: RunOptions): Promise<FitResult[]> {
  const { lang, theme, project, out, english } = options;
  const results: FitResult[] = [];

  const capture = async ({ suffix, scroll = 'all' }: CaptureOptions = {}) => {
    const name = suffix ? `${item.name}-${suffix}` : item.name;
    const base = out ? join(out, lang, project, theme, name) : null;
    // The dock's selection pill and sheet entrances start a moment after their screen is laid out.
    await page.waitForTimeout(500);
    await settle(page);
    const scrolling = scroll === 'all' && (await page.evaluate(markScroller));
    const flags: Flag[] = [];
    const texts = new Map<string, PageFit['texts'][number]>();
    const boxes = new Map<string, PageFit['boxes'][number]>();
    const images: string[] = [];
    if (scrolling) {
      await page.evaluate(() => document.querySelector('[data-fit-scroller]')?.scrollTo(0, 0));
      await settle(page);
    }
    for (let index = 0; index < 14; index += 1) {
      if (index) {
        if (!scrolling || !(await page.evaluate(scrollOn))) break;
        await settle(page);
      }
      if (base) {
        const file = `${base}${index ? `~${index + 1}` : ''}.jpg`;
        await mkdir(dirname(file), { recursive: true });
        await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
        images.push(file.slice(file.lastIndexOf('/') + 1));
      }
      const fit = await page.evaluate(checkFit, { names: SEEDED_NAMES });
      for (const flag of fit.flags) {
        if (!flags.some((other) => other.type === flag.type && other.key === flag.key)) flags.push(flag);
      }
      for (const text of fit.texts) texts.set(text.key, text);
      for (const box of fit.boxes) boxes.set(box.key, box);
    }
    const fit: PageFit = { flags, texts: [...texts.values()], boxes: [...boxes.values()] };
    if (english) fit.flags.push(...compareWithEnglish(fit, await english(name)));
    const result: FitResult = { state: name, area: item.area, lang, theme, project, images, ...fit };
    results.push(result);
    if (base) {
      await mkdir(dirname(base), { recursive: true });
      await writeFile(`${base}.json`, JSON.stringify(result, null, 1));
    }
  };

  let opened = false;
  const app: FitApp = {
    page,
    lang,
    t: translator(lang),
    capture,
    open: async ({ data = 'rich', seed: edit, hour = 14 }: OpenOptions = {}) => {
      const seed = data === 'rich' ? richSeed() : emptySeed();
      edit?.(seed);
      // Lisbon is UTC+1 on the frozen day.
      await startClockAt(page, Date.UTC(TODAY.year, TODAY.month, TODAY.day, hour - 1));
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await seedStorage(page, seed, lang, theme);
      await page.goto('/');
      await expect(page.getByRole('tab').first()).toBeAttached();
      opened = true;
    },
  };
  await item.steps(app);
  if (!opened) throw new Error(`State ${item.name} never opened the app`);
  if (!results.length) await capture();
  return results;
}

/** English results for comparison: the stored round's, else measured now in a second context. */
export function englishBaseline(browser: Browser, contextOptions: BrowserContextOptions, item: FitState, options: RunOptions) {
  let measured: Promise<FitResult[]> | null = null;
  return async (name: string): Promise<PageFit> => {
    const stored = options.out ? join(options.out, 'en', options.project, options.theme, `${name}.json`) : null;
    if (stored && existsSync(stored)) return JSON.parse(await readFile(stored, 'utf8')) as PageFit;
    measured ??= (async () => {
      const context = await browser.newContext({ ...contextOptions, ...fitContext('en', options.theme) });
      try {
        return await runState(await context.newPage(), item, { ...options, lang: 'en', out: null, english: null });
      } finally {
        await context.close();
      }
    })();
    const found = (await measured).find((result) => result.state === name);
    if (!found) throw new Error(`No English capture called ${name}`);
    return found;
  };
}
