/**
 * App Store captures: the screens of the store page in every interface language, at the iPhone Pro Max size
 * (1320 × 2868), with a fictional history and a status bar at 9:41. They go to `STORE_OUT/<language>/<screen>.png`;
 * the store images are composed from them. `STORE_LANGS` and `STORE_THEMES` (comma lists) narrow a run.
 *
 *   STORE_OUT=<folder> npm run test:visual -- tests/e2e/visual/capture-store.spec.ts --project=iphone-air
 */
import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';

import { exerciseCatalog } from '../../../src/data/exerciseCatalog';
import { exerciseText } from '../../../src/domain/exercises/exerciseText';
import { INTERFACE_LANGUAGES, type Language } from '../../../src/i18n/languages';
import { translator } from '../../../src/i18n/translate';
import { startClockAt } from '../support/languageFit/capture';
import { BROWSER_LOCALE } from '../support/languageFit/options';
import { deviceInsets, ENGLISH, seedMarketing, type MarketingText } from '../support/marketingSeed';

const OUT = process.env.STORE_OUT;
const chosen = (name: string, all: readonly string[]) => process.env[name]?.split(',') ?? all;
/** A Thursday morning: the week already has workouts in it, and the next one in the plan is Pull. */
const NOW = new Date(2027, 0, 14, 9, 41);

const TEXT: Record<Language, MarketingText> = {
  en: ENGLISH,
  'pt-PT': {
    push: 'Push', pull: 'Pull', legs: 'Pernas', run: 'Corrida leve', mobility: 'Mobilidade', plan: 'Bloco de força',
    planDetail: 'Três dias por semana.', note: 'O supino correu bem. Pausa em baixo na última série.', bodyWeight: 'Peso corporal',
  },
  es: {
    push: 'Empuje', pull: 'Tirón', legs: 'Pierna', run: 'Carrera suave', mobility: 'Movilidad', plan: 'Bloque de fuerza',
    planDetail: 'Tres días a la semana.', note: 'El press fue bien. Pausa abajo en la última serie.', bodyWeight: 'Peso corporal',
  },
  fr: {
    push: 'Push', pull: 'Pull', legs: 'Jambes', run: 'Footing', mobility: 'Mobilité', plan: 'Bloc de force',
    planDetail: 'Trois jours par semaine.', note: 'Bon développé couché. Pause en bas à la dernière série.', bodyWeight: 'Poids du corps',
  },
  de: {
    push: 'Push', pull: 'Pull', legs: 'Beine', run: 'Lockerer Lauf', mobility: 'Mobilität', plan: 'Kraftblock',
    planDetail: 'Drei Tage pro Woche.', note: 'Bankdrücken lief gut. Letzter Satz mit Pause.', bodyWeight: 'Körpergewicht',
  },
  it: {
    push: 'Push', pull: 'Pull', legs: 'Gambe', run: 'Corsa facile', mobility: 'Mobilità', plan: 'Blocco di forza',
    planDetail: 'Tre giorni a settimana.', note: "La panca è andata bene. Fermo in basso nell'ultima serie.", bodyWeight: 'Peso corporeo',
  },
  ru: {
    push: 'Жим', pull: 'Тяга', legs: 'Ноги', run: 'Лёгкий бег', mobility: 'Мобильность', plan: 'Силовой блок',
    planDetail: 'Три дня в неделю.', note: 'Жим пошёл хорошо. Последний подход с паузой.', bodyWeight: 'Вес тела',
  },
};

/** The bar iOS draws over the app, which a browser does not have. */
async function statusBar(page: Page, color: string): Promise<void> {
  await page.evaluate((ink) => {
    document.getElementById('store-status-bar')?.remove();
    const bar = document.createElement('div');
    bar.id = 'store-status-bar';
    bar.style.cssText = `position:fixed;inset:0 0 auto;height:62px;z-index:99999;pointer-events:none;color:${ink}`;
    bar.innerHTML = `<svg width="440" height="62" viewBox="0 0 440 62" fill="currentColor">
      <text x="70" y="40" text-anchor="middle" font-family="Manrope_600SemiBold, Manrope-SemiBold, Manrope" font-weight="600" font-size="17">9:41</text>
      <g transform="translate(338 28)"><rect y="8" width="3.2" height="4.5" rx="1"/><rect x="5" y="5.5" width="3.2" height="7" rx="1"/><rect x="10" y="3" width="3.2" height="9.5" rx="1"/><rect x="15" width="3.2" height="12.5" rx="1"/></g>
      <g transform="translate(363 28)" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M1.6 4.6a10.4 10.4 0 0 1 14 0M4.3 7.6a6.4 6.4 0 0 1 8.6 0"/><path d="M8.6 11.1v.01" stroke-width="3.2"/></g>
      <g transform="translate(386 27.5)"><rect x=".5" y=".5" width="24" height="12.5" rx="4" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="21" height="9.5" rx="2.6"/><path d="M26 4.6v4.3c.9-.3 1.5-1.2 1.5-2.15S26.900 4.900 26 4.600z" opacity=".45"/></g></svg>`;
    document.body.appendChild(bar);
  }, color);
}

for (const lang of chosen('STORE_LANGS', INTERFACE_LANGUAGES) as Language[]) {
  for (const appearance of chosen('STORE_THEMES', ['light', 'dark']) as ('light' | 'dark')[]) {
    test.describe(`store captures (${lang} ${appearance})`, () => {
      test.use({ locale: BROWSER_LOCALE[lang], colorScheme: appearance, viewport: { width: 440, height: 956 } });

      const t = translator(lang);
      const shot = async (page: Page, name: string) => {
        await statusBar(page, appearance === 'dark' ? '#fff' : '#17191C');
        await page.waitForTimeout(700);
        await page.screenshot({ path: join(OUT!, lang, `${name}-${appearance}.png`) });
      };
      const open = async (page: Page, withActive = false, layout?: unknown[]) => {
        await deviceInsets(page);
        await startClockAt(page, NOW.getTime());
        await seedMarketing(page, {
          appearance, withActive, now: NOW, text: TEXT[lang], layout,
          preferences: { interfaceLanguage: lang, exerciseLanguage: 'interface' },
          extra: withActive ? { '@forge/rest-timer-v1': { workoutId: 'site-active', endAt: NOW.getTime() + 78_000, duration: 120 } } : {},
        });
        await page.goto('/');
      };
      const tab = (page: Page, key: Parameters<typeof t>[0]) =>
        page.getByRole('tab', { name: t(key as 'common.plans'), exact: true }).click();
      const openExercise = async (page: Page, id: string) => {
        const text = exerciseText(lang);
        const item = exerciseCatalog.find((entry) => entry.id === id)!;
        await tab(page, 'common.settings');
        await page.getByTestId('settings-scroll').getByText(t('common.exercises'), { exact: true }).click();
        await page.getByTestId('exercise-library-type-all').click();
        await page.getByTestId('exercise-browser-loading').waitFor({ state: 'detached' });
        const field = page.getByLabel(t('exercises.searchExercises'), { exact: true });
        const row = page.getByRole('button', { name: t('exercises.openNamed', { name: text.variationDetail(item) || text.catalogName(item) }), exact: true });
        const group = page.getByTestId('exercise-browser-scroll').getByText(text.group(item.group), { exact: true });
        await expect(async () => {
          await field.fill('');
          await field.fill(text.catalogName(item));
          await expect(row.or(group).first()).toBeVisible({ timeout: 3000 });
        }).toPass();
        if (!(await row.count())) await group.first().click();
        await row.first().click();
        await page.getByTestId('exercise-info-screen').waitFor();
      };

      test.beforeEach(({}, info) => {
        test.skip(!OUT || info.project.name !== 'iphone-air', 'Runs on request: STORE_OUT=<folder>, iPhone profile.');
        test.setTimeout(50_000);
      });

      test('live workout', async ({ page }) => {
        await open(page, true);
        await tab(page, 'common.workout');
        await page.getByText(TEXT[lang].pull, { exact: true }).first().waitFor();
        await statusBar(page, appearance === 'dark' ? '#fff' : '#17191C');
        // Both clocks roll their digits on the whole second; wait for the next one to come to rest.
        await page.waitForTimeout(700);
        await page.evaluate(() => new Promise((done) => setTimeout(done, 1600 - (Date.now() % 1000))));
        await page.screenshot({ path: join(OUT!, lang, `live-${appearance}.png`) });
      });

      test('dashboard, plans, history and details', async ({ page }) => {
        await open(page, false, [
          { id: 'start', kind: 'start', visible: true },
          { id: 'week', kind: 'week', visible: true },
          { id: 'muscle-heatmap', kind: 'muscle-heatmap', visible: true },
          { id: 'streak', kind: 'streak', visible: true },
          { id: 'consistency', kind: 'consistency', visible: true },
        ]);
        await page.getByTestId('dashboard-header-title').waitFor();
        await shot(page, 'dashboard');
        await page.getByRole('button', { name: t('dashboard.openHeatmap'), exact: true }).click();
        await page.getByRole('button', { name: t('dashboard.editView'), exact: true }).waitFor();
        await shot(page, 'muscles');
        await page.goBack();
        await tab(page, 'common.plans');
        await page.getByText(TEXT[lang].plan).first().waitFor();
        await shot(page, 'plans');
        await tab(page, 'common.history');
        await page.getByText(TEXT[lang].push, { exact: true }).first().waitFor();
        await shot(page, 'history');
        await page.getByText(TEXT[lang].push, { exact: true }).first().click();
        await page.getByTestId('workout-details-summary').waitFor();
        await shot(page, 'details');
      });

      test('exercise in 3D', async ({ page }) => {
        await open(page);
        await openExercise(page, 'barbell-squat');
        await expect(page.getByTestId('exercise-canvas')).toHaveCSS('opacity', '1', { timeout: 20_000 });
        await page.waitForTimeout(1200);
        await shot(page, 'exercise');
      });

      test('exercise progress', async ({ page }) => {
        await open(page);
        await openExercise(page, 'barbell-bench-press');
        await page.getByRole('radio', { name: t('exercises.tabProgress'), exact: true }).click();
        await page.getByTestId('exercise-progress-content').waitFor();
        await shot(page, 'progress');
      });
    });
  }
}
