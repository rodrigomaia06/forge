/**
 * The Exercises area: the library, the catalogue browser with its filters and custom-exercise form, and the exercise
 * page's three tabs, with and without a 3D animation and history. The app's longest translated group and exercise
 * names are picked per language, so the catalogue needs only a few viewports.
 */
import { expect, type Locator } from '@playwright/test';

import { exerciseCatalog, type ExerciseCatalogItem } from '../../../../../src/data/exerciseCatalog';
import { exerciseText } from '../../../../../src/domain/exercises/exerciseText';
import { taxonomyText } from '../../../../../src/i18n/taxonomy';
import { daysAgo, SEEDED_NAMES, workout, type Seed } from '../seed';
import { failWrites, type FitApp, type OpenOptions } from '../state';
import { button, onePage, openTab, tall } from './plans';
import { openSettingsRow } from './settings';

type Steps = (app: FitApp) => Promise<unknown>;

const byId = (app: FitApp, testID: string) => app.page.getByTestId(testID);
const wait = (app: FitApp, testID: string) => byId(app, testID).waitFor();
const press = (app: FitApp, name: string) => button(app.page, name).click();
const dialog = (app: FitApp) => app.page.getByRole('dialog').last().waitFor();

const CUSTOM: ExerciseCatalogItem = {
  id: 'custom-sled', name: 'Heavy sandbag shouldering with a pause at the lap', group: 'Heavy sandbag shouldering with a pause at the lap',
  equipment: 'Sandbag', category: 'Strength', primaryMuscle: 'Glutes', secondaryMuscles: ['Lower back', 'Upper back', 'Forearms'],
  aliases: [], workoutTypeIds: ['strength', 'calisthenics'], trackingType: 'weight-reps', laterality: 'unilateral',
};
SEEDED_NAMES.push(CUSTOM.name);
const withCustom = (seed: Seed) => { seed.extra = { ...seed.extra, '@forge/custom-exercises': [CUSTOM] }; };

const WALK = [
  'exercises/library', 'exercises/browser-form-details', 'exercises/info-figures-unilateral',
  'exercises/info-progress-excluded', 'exercises/info-history',
];
function exercises(name: string, after: Steps, options: OpenOptions = {}) {
  onePage(`exercises/${name}`, 'exercises', WALK, async (app) => {
    await app.open({ ...options, seed: (seed) => { withCustom(seed); options.seed?.(seed); } });
    await openTab(app, 'common.settings');
    await openSettingsRow(app, 'common.exercises');
    await wait(app, 'exercise-library-scroll');
    await after(app);
  });
}

// --- Library ---
exercises('library', async () => {});

// --- Browser ---
const openBrowser = async (app: FitApp, type = 'all') => {
  await byId(app, `exercise-library-type-${type}`).click();
  await wait(app, 'exercise-browser-scroll');
  await byId(app, 'exercise-browser-loading').waitFor({ state: 'detached' });
};
const search = (app: FitApp, text: string) =>
  app.page.getByLabel(app.t('exercises.searchExercises'), { exact: true }).fill(text);
/** Search until `row` shows: mobile WebKit now and then keeps the old list after a fill. */
async function searchFor(app: FitApp, text: string, row: Locator) {
  await expect(async () => {
    await search(app, '');
    await search(app, text);
    await row.first().waitFor({ timeout: 6_000 });
  }).toPass({ timeout: 45_000 });
}
function browser(name: string, after: Steps, type?: string, options?: OpenOptions) {
  exercises(`browser-${name}`, async (app) => {
    await openBrowser(app, type);
    await after(app);
  }, options);
}
/** The top of a long catalogue list is enough. */
const top = (app: FitApp) => app.capture({ scroll: 'current' });
browser('all', top);
browser('custom-empty', async () => {}, 'custom', {
  seed: (seed) => { seed.extra = {}; },
});

const longest = <T>(items: T[], label: (item: T) => string) =>
  items.reduce((best, item) => (label(item).length > label(best).length ? item : best));
const rowName = (app: FitApp, item: ExerciseCatalogItem) => {
  const text = exerciseText(app.lang);
  return text.variationDetail(item) || text.catalogName(item);
};
/** A group's row that expands its variations; a search changes the count it names. */
const groupRow = (app: FitApp, group: string) => {
  const name = exerciseText(app.lang).group(group);
  // One count of each plural form, so "2 variants" and "5 variants" both match.
  const forms = [1, 2, 5].map((count) => app.t('exercises.groupVariations', { name, count })
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(String(count), '\\d+'));
  return button(app.page, new RegExp(`^(?:${forms.join('|')})$`));
};
const groups = [...new Set(exerciseCatalog.map((item) => item.group))];
const longestGroup = (app: FitApp, variations: boolean) => longest(
  groups.filter((group) => (exerciseCatalog.filter((item) => item.group === group).length > 1) === variations),
  (group) => exerciseText(app.lang).group(group),
);
browser('long-group', async (app) => {
  const group = longestGroup(app, true);
  const label = exerciseText(app.lang).group(group);
  await searchFor(app, label, groupRow(app, group));
  await groupRow(app, group).click();
  await byId(app, `exercise-variations-${group}`).waitFor();
});
browser('search-none', (app) => search(app, 'zzzz'));
// The single-row swipe does not open with a mouse (the tap wins), so the hidden button is clicked as the specs do.
browser('delete-confirm', async (app) => {
  await button(app.page, app.t('exercises.deleteNamed', { name: CUSTOM.name })).dispatchEvent('click');
  await wait(app, 'exercise-delete-confirm');
}, 'custom', {
  seed: (seed) => {
    // Deletion asks only for an exercise that saved workouts use.
    const used = seed.workouts[0].exercises[0];
    used.exerciseId = CUSTOM.id;
    used.name = CUSTOM.name;
    used.exerciseSnapshot = { id: CUSTOM.id, name: CUSTOM.name, trackingType: 'weight-reps' };
  },
});

// --- Filters ---
const openFilters = async (app: FitApp) => {
  await press(app, app.t('common.filters'));
  await wait(app, 'catalog-filter-summary-scroll');
};
browser('filters', openFilters);
/** Facet rows in the order the sheet shows them; their labels hold the facet's translated title. */
const facetRow = (app: FitApp, index: number) => byId(app, 'catalog-filter-summary-scroll').getByRole('button').nth(index);
for (const [index, name] of ['first', 'second'].entries()) {
  browser(`filters-facet-${name}`, async (app) => {
    await openFilters(app);
    await facetRow(app, index).click();
    await byId(app, 'catalog-filter-summary-scroll').waitFor({ state: 'detached' });
  });
}
browser('filters-facet-none', async (app) => {
  await openFilters(app);
  await facetRow(app, 1).click();
  await byId(app, 'catalog-filter-content').getByRole('textbox').fill('zzzz');
});
async function chooseFirstOption(app: FitApp) {
  await openFilters(app);
  await facetRow(app, 1).click();
  await byId(app, 'catalog-filter-content').getByRole('checkbox').first().click();
}
browser('filters-selected', async (app) => {
  await chooseFirstOption(app);
  await press(app, app.t('common.backToFilters'));
  await wait(app, 'catalog-filter-summary-scroll');
});
browser('filters-applied', async (app) => {
  await chooseFirstOption(app);
  await press(app, app.t('common.backToFilters'));
  await byId(app, 'exercise-filter-sheet-surface').getByRole('button').last().click();
  await byId(app, 'exercise-filter-sheet-surface').waitFor({ state: 'detached' });
  await top(app);
});

// --- Custom exercise form ---
async function openForm(app: FitApp) {
  await press(app, app.t('exercises.createCustom'));
  await app.page.getByLabel(app.t('exercises.exerciseName'), { exact: true }).waitFor();
}
const details = async (app: FitApp) => {
  await openForm(app);
  await press(app, app.t('exercises.optionalDetails'));
  await button(app.page, app.t('exercises.backToForm')).waitFor({ state: 'detached' });
};
const row = (app: FitApp, key: 'exercises.exerciseGroup' | 'exercises.workoutTypes' | 'exercises.primaryMuscle' | 'exercises.secondaryMuscles') =>
  byId(app, 'custom-exercise-form-surface').getByText(app.t(key), { exact: true }).last().click();
const selectorReady = (app: FitApp) => button(app.page, app.t('exercises.backToForm')).waitFor();

browser('form', openForm);
browser('form-details', async (app) => {
  await details(app);
  await byId(app, 'exercise-form-unilateral-switch').scrollIntoViewIfNeeded();
});
browser('form-category', async (app) => {
  await openForm(app);
  await press(app, app.t('exercises.exerciseCategory'));
  await selectorReady(app);
  await tall(app, 2200);
});
browser('form-equipment', async (app) => {
  await openForm(app);
  await press(app, app.t('exercises.equipment'));
  await wait(app, 'exercise-equipment-selector-scroll');
  await tall(app, 2600);
});
browser('form-equipment-custom', async (app) => {
  await openForm(app);
  await press(app, app.t('exercises.equipment'));
  await press(app, app.t('exercises.addCustomEquipment'));
  await app.page.getByLabel(app.t('exercises.customEquipment'), { exact: true }).waitFor();
});
for (const [name, key] of [
  ['group', 'exercises.exerciseGroup'],
  ['workout-types', 'exercises.workoutTypes'],
  ['primary', 'exercises.primaryMuscle'],
] as const) {
  browser(`form-${name}`, async (app) => {
    await details(app);
    await row(app, key);
    await selectorReady(app);
    if (name === 'primary') await tall(app, 2400);
  });
}
browser('form-group-new', async (app) => {
  await details(app);
  await row(app, 'exercises.exerciseGroup');
  await app.page.getByLabel(app.t('exercises.searchGroups'), { exact: true }).fill('Yoke');
  // The "add this group" row follows the whole group list, which renders after a frame.
  const add = app.page.getByRole('radio', { name: app.t('exercises.addGroup', { name: 'Yoke' }), exact: true });
  await add.scrollIntoViewIfNeeded();
  await app.capture({ scroll: 'current' });
});
browser('form-variation', async (app) => {
  const label = exerciseText(app.lang).group(longestGroup(app, false));
  await search(app, label);
  // WebKit never reports this button as stable.
  await button(app.page, app.t('exercises.addVariationTo', { name: label })).dispatchEvent('click');
  await app.page.getByLabel(app.t('exercises.exerciseName'), { exact: true }).waitFor();
});
browser('form-discard', async (app) => {
  await openForm(app);
  await app.page.getByLabel(app.t('exercises.exerciseName'), { exact: true }).fill('Yoke walk');
  await byId(app, 'custom-exercise-form-surface').getByRole('button', { name: app.t('exercises.closeForm'), exact: true }).click();
  await app.page.getByText(app.t('common.discardChangesTitle'), { exact: true }).waitFor();
});
browser('form-duplicate', async (app) => {
  const save = async () => {
    await openForm(app);
    await app.page.getByLabel(app.t('exercises.exerciseName'), { exact: true }).fill('Yoke walk');
    await press(app, app.t('exercises.saveVariation'));
  };
  await save();
  await byId(app, 'custom-exercise-form-surface').waitFor({ state: 'detached' });
  await save();
  await app.page.getByText(app.t('exercises.duplicate'), { exact: true }).waitFor();
});

// --- Exercise page ---
async function openExercise(app: FitApp, id: string) {
  const item = id === CUSTOM.id ? CUSTOM
    : id === 'long' ? longest(exerciseCatalog, (entry) => exerciseText(app.lang).catalogName(entry))
    : exerciseCatalog.find((entry) => entry.id === id)!;
  await openBrowser(app);
  const text = exerciseText(app.lang);
  const open = button(app.page, app.t('exercises.openNamed', { name: rowName(app, item) })).first();
  // A group with one matching exercise shows the group's name instead.
  const single = button(app.page, app.t('exercises.openNamed', { name: text.group(item.group) })).first();
  const grouped = groupRow(app, item.group);
  await searchFor(app, text.catalogName(item), open.or(single).or(grouped));
  if (await grouped.count()) await grouped.click();
  await open.or(single).first().click();
  await wait(app, 'exercise-info-screen');
}
/** The 3D player is ready once its canvas shows over the still picture. */
const animationReady = (app: FitApp) =>
  expect(app.page.getByTestId('exercise-canvas')).toHaveCSS('opacity', '1', { timeout: 20_000 });
function info(name: string, id: string, after: Steps = async () => {}, options?: OpenOptions) {
  exercises(`info-${name}`, async (app) => {
    await openExercise(app, id);
    await after(app);
  }, options);
}
const BENCH = 'barbell-bench-press';
const SPLIT = 'bulgarian-split-squat-barbell';
info('animated', BENCH, animationReady);
info('figures-unilateral', SPLIT);
info('long-name', 'long');
info('custom-options', CUSTOM.id, async (app) => {
  await press(app, app.t('exercises.options'));
  await dialog(app);
});
info('custom-delete-confirm', CUSTOM.id, async (app) => {
  await press(app, app.t('exercises.options'));
  await press(app, app.t('exercises.deleteExercise'));
  await app.page.getByText(app.t('exercises.deleteTitle'), { exact: true }).waitFor();
});
/** The rest rows of the settings group, in order: between sets, then between sides. */
async function openRest(app: FitApp, index: number) {
  await byId(app, 'exercise-settings-group').getByRole('button').nth(index).click();
  await wait(app, 'exercise-rest-selection-view');
}
info('rest-sheet', SPLIT, (app) => openRest(app, 0));
info('rest-save-failed', SPLIT, async (app) => {
  await openRest(app, 0);
  await failWrites(app.page, '@forge/settings-preferences');
  await press(app, app.t('exercises.useDefault'));
  await app.page.getByText(app.t('exercises.restSaveFailed'), { exact: true }).waitFor();
});

// --- Progress and history tabs ---
/** Recent sessions of the other tracking kinds, so their progress metrics have data. */
function tracked(seed: Seed) {
  const add = (id: string, trackingType: 'duration' | 'distance-duration', values: (i: number) => object) => {
    for (let i = 0; i < 4; i += 1) {
      seed.workouts.push(workout(`${id}-${i}`, 4 + i * 9, {
        exercises: [{
          id: `${id}-e${i}`, exerciseId: id, name: id,
          exerciseSnapshot: { id, name: id, trackingType },
          sets: [{ id: `${id}-s${i}`, weight: '', reps: '', completed: true, ...values(i) }],
        }],
      }));
    }
  };
  add('plank', 'duration', (i) => ({ measurements: [{ id: 'd', kind: 'duration', unit: 'sec', value: 185 - i * 10 }] }));
  add('running', 'distance-duration', (i) => ({
    measurements: [
      { id: 'k', kind: 'distance', unit: 'km', value: 12.5 - i },
      { id: 'd', kind: 'duration', unit: 'sec', value: 3725 - i * 60 },
    ],
  }));
}
/** A tab of the exercise page; its segmented switch labels them. */
const tab = async (app: FitApp, key: 'exercises.tabProgress' | 'common.history') => {
  await app.page.getByRole('radio', { name: app.t(key), exact: true }).click();
};
function progress(name: string, id: string, after: Steps = async () => {}, seed?: (seed: Seed) => void) {
  info(`progress${name}`, id, async (app) => {
    await tab(app, 'exercises.tabProgress');
    await after(app);
  }, { seed });
}
const menu = async (app: FitApp, key: 'exercises.progressMetric' | 'exercises.progressRange') => {
  await press(app, app.t(key));
  await wait(app, 'forge-dropdown-panel');
};
const content = (app: FitApp) => wait(app, 'exercise-progress-content');
progress('', BENCH, content);
progress('-metric-menu', BENCH, (app) => menu(app, 'exercises.progressMetric'));
progress('-range-menu', BENCH, (app) => menu(app, 'exercises.progressRange'));
progress('-excluded', BENCH, content, (seed) => {
  // The app's progressScope for the default metric.
  seed.preferences.exerciseProgressOverrides = {
    [JSON.stringify([`id:${BENCH}`, 'weight-reps', 'volume'])]: { today: 'exclude', 'mon-am': 'exclude', 'w0-0': 'exclude' },
  };
});
progress('-duration', 'plank', content, tracked);
progress('-distance', 'running', content, tracked);
progress('-empty', 'pull-up', (app) => wait(app, 'exercise-progress-empty'), (seed) => { seed.workouts = []; });
progress('-empty-range', BENCH, async (app) => {
  await menu(app, 'exercises.progressRange');
  await byId(app, 'forge-dropdown-panel').getByText(app.t('exercises.rangeDays', { count: 7 }), { exact: true }).click();
  await wait(app, 'exercise-progress-empty');
}, (seed) => { seed.workouts = seed.workouts.filter((item) => item.startedAt < daysAgo(20)); });

function history(name: string, id: string, after: Steps = async () => {}, seed?: (seed: Seed) => void) {
  info(`history${name}`, id, async (app) => {
    await tab(app, 'common.history');
    await after(app);
  }, { seed });
}
const sessions = (app: FitApp) => wait(app, 'previous-sessions-scroll');
history('', BENCH, sessions);
history('-empty', 'pull-up', (app) => wait(app, 'exercise-history-empty'), (seed) => { seed.workouts = []; });
history('-off-session', BENCH, async (app) => { await sessions(app); await app.capture({ scroll: 'current' }); }, (seed) => {
  for (const item of seed.workouts) for (const block of item.exercises) block.offSession = true;
});
history('-distance', 'running', sessions, tracked);
history('-set-details', BENCH, async (app) => {
  await sessions(app);
  await app.page.locator('[data-testid^="previous-session-card-"]').first().getByRole('button').nth(1).click();
  await wait(app, 'set-details-sheet');
});

// A fixed type with a long name in the browser's title.
browser('type-long', async (app) => {
  await app.page.getByText(taxonomyText(app.t, 'workoutTypes', 'Olympic weightlifting'), { exact: true }).last().waitFor();
  await top(app);
}, 'olympic-weightlifting');
