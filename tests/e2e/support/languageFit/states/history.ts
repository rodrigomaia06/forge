/**
 * The History and share area: the timeline with its swipe action, empty states and filter sheet, workout details
 * with their sheets and dialogs, the past-workout editor (new, existing and the live one) and the share card.
 */
import type { Locator } from '@playwright/test';

import { exerciseCatalog } from '../../../../../src/data/exerciseCatalog';
import type { Workout } from '../../../../../src/types';
import { daysAgo, LONG_WORKOUT, plan, ROUTINE_NAMES, SEEDED_NAMES, workout, type Seed } from '../seed';
import { failWrites, state, type FitApp, type OpenOptions } from '../state';
import {
  ATTRIBUTE_ICONS,
  ATTRIBUTES,
  bench,
  button,
  liveWorkout,
  movement,
  navigate,
  NOTE,
  openLive,
  pattern,
  set,
  swipeLeft,
} from './live';

/** A plan with no routines, which the editor's chooser still lists. */
const EMPTY_PLAN = 'Deload block still to be written';
SEEDED_NAMES.push(EMPTY_PLAN);

// --- Data ---

/** The exercises of the live states' busiest workout, as recorded. */
function recorded(): Workout['exercises'] {
  const source = liveWorkout([bench()]);
  const rows = exerciseCatalog.filter((item) => item.trackingType === 'distance-duration').slice(0, 1);
  const unilateral = exerciseCatalog.find((item) => item.laterality === 'unilateral' && item.trackingType === 'weight-reps')!;
  return [
    ...source.exercises.map((exercise) => ({ ...exercise, sets: exercise.sets.map((item) => ({ ...item, completed: true })) })),
    movement(unilateral, [
      set('42.5', '12', { completed: true, sideCompletion: { left: true, right: true } }),
      set('42.5', '12', { sideCompletion: { left: true, right: false } }),
    ]),
    ...rows.map((item) =>
      movement(item, [
        set('', '', {
          completed: true,
          measurements: [
            { id: 'd1', kind: 'distance', unit: 'km', value: 42.195 },
            { id: 't1', kind: 'duration', unit: 'sec', value: 12_600 },
          ],
        }),
      ]),
    ),
  ];
}

const detail = (over: Partial<Workout> = {}): Workout =>
  workout(
    'detail',
    0,
    {
      name: LONG_WORKOUT,
      type: 'Strength',
      durationSeconds: 45_296,
      averageRestSeconds: 605,
      note: `${NOTE} ${NOTE}`,
      attributes: { ...ATTRIBUTES, 'Sleep quality last night': 'Poor, five hours' },
      attributeIcons: { ...ATTRIBUTE_ICONS },
      exercises: recorded(),
      ...over,
    },
    8,
  );
SEEDED_NAMES.push('Poor, five hours');

/** A few workouts in each kind of timeline group, two on one day and one without exercises. */
const timeline = () => [
  detail(),
  workout('yesterday', 1),
  workout('day-am', 2, { name: ROUTINE_NAMES[1] }),
  workout('day-pm', 2, { name: 'Mobility', type: 'Mobility', exercises: [] }, 18),
  workout('last-week', 7),
  workout('two-weeks', 15),
  workout('months', 70),
  workout('year', 400),
];

const only = (make: () => Workout[]) => (seed: Seed) => {
  seed.workouts = make();
};

// --- Helpers ---

async function openHistory(app: FitApp, options: OpenOptions = {}) {
  await app.open({ seed: only(timeline), ...options });
  await app.page.getByRole('tab', { name: app.t('common.history'), exact: true }).click();
  await app.page.getByTestId('history-header').waitFor();
}

async function openDetails(app: FitApp, options: OpenOptions = {}, id = 'detail') {
  await openHistory(app, options);
  await app.page.getByTestId(`history-card-${id}`).click();
  await app.page.getByTestId('workout-details-summary').waitFor();
}

function history(name: string, steps: (app: FitApp) => Promise<unknown>) {
  state(`history/${name}`, 'history', async (app) => {
    await steps(app);
  });
}

const dialog = (app: FitApp, testID: string) => app.page.getByTestId(testID).waitFor();
const text = (app: FitApp, value: string) => app.page.getByText(value, { exact: true });

// --- Timeline ---

history('list', (app) => openHistory(app));
history('row-swiped', async (app) => {
  await openHistory(app);
  await swipeLeft(app.page.getByTestId('history-card-yesterday'));
  await app.capture({ scroll: 'current' });
});
history('empty', (app) => openHistory(app, { data: 'empty', seed: undefined }));
history('dialog-workout-in-progress', async (app) => {
  await openLive(app, { data: 'empty' });
  await app.page.getByRole('tab', { name: app.t('common.history'), exact: true }).click();
  await button(app, app.t('history.startWorkout')).click();
  await dialog(app, 'resume-workout-notice');
});

// --- Filter sheet ---

async function openFilters(app: FitApp) {
  await openHistory(app);
  await button(app, app.t('history.filter')).click();
  await app.page.getByTestId('history-filter-summary').waitFor();
}
const filterRow = (app: FitApp, title: 'history.workoutType' | 'history.dateRange' | 'history.from' | 'history.to') =>
  button(app, pattern(app, 'history.editFilter', { title: app.t(title) })).click();
async function openTypes(app: FitApp) {
  await openFilters(app);
  await filterRow(app, 'history.workoutType');
  await app.page.getByRole('checkbox').first().waitFor();
}
async function openDates(app: FitApp) {
  await openFilters(app);
  await filterRow(app, 'history.dateRange');
  await app.page.getByTestId('history-filter-date-mode').waitFor();
}
const mode = (app: FitApp, key: 'history.month' | 'history.customDates') =>
  app.page.getByTestId('history-filter-date-mode').getByText(app.t(key), { exact: true }).click();

history('filter', openFilters);
history('filter-types', openTypes);
history('filter-types-none', async (app) => {
  await openTypes(app);
  await app.page.getByRole('textbox', { name: app.t('history.searchTypeFilters'), exact: true }).fill('zzzz');
});
history('filter-dates', openDates);
history('filter-dates-month', async (app) => {
  await openDates(app);
  await mode(app, 'history.month');
  await app.page.getByTestId('history-filter-month').waitFor();
});
history('filter-dates-custom', async (app) => {
  await openDates(app);
  await mode(app, 'history.customDates');
});
for (const end of ['from', 'to'] as const) {
  history(`filter-date-${end}`, async (app) => {
    await openDates(app);
    await mode(app, 'history.customDates');
    await filterRow(app, `history.${end}`);
    await app.page.getByTestId(`history-filter-${end}-picker`).waitFor();
  });
}
history('filter-two-applied', async (app) => {
  await openTypes(app);
  await app.page.getByRole('checkbox').first().click();
  await button(app, app.t('history.backToFilters')).click();
  await filterRow(app, 'history.dateRange');
  await mode(app, 'history.month');
  await button(app, app.t('history.backToFilters')).click();
  await app.page.getByTestId('history-filter-summary').waitFor();
});
history('empty-filtered', async (app) => {
  await openHistory(app, { seed: only(() => [detail()]) });
  await button(app, app.t('history.filter')).click();
  await filterRow(app, 'history.dateRange');
  await mode(app, 'history.month');
  await button(app, app.t('history.previousMonth')).click();
  await button(app, app.t('history.backToFilters')).click();
  await button(app, app.t('history.applyCount', { count: 1 })).click();
  await app.page.getByTestId('history-empty').waitFor();
});

// --- Workout details ---

/** Open every collapsed exercise; its label then turns from "expand" into "collapse". */
async function expandAll(app: FitApp) {
  const closed = button(app, pattern(app, 'live.expandNamed'));
  while (await closed.count()) await closed.first().click();
}
history('details', async (app) => {
  await openDetails(app);
  await app.capture();
  await button(app, app.t('history.showDetails')).click();
  await expandAll(app);
  await app.capture({ suffix: 'expanded' });
});
history('details-imperial', async (app) => {
  await openDetails(app, { seed: (seed) => { seed.workouts = timeline(); seed.preferences.units = 'imperial'; } });
  await button(app, pattern(app, 'live.expandNamed')).first().click();
  await app.capture({ scroll: 'current' });
});
history('details-one-attribute', async (app) => {
  await openDetails(app, {
    seed: only(() => [
      detail({
        name: 'Push',
        note: '',
        averageRestSeconds: undefined,
        attributes: { 'Gym and platform number': ATTRIBUTES['Gym and platform number'] },
        exercises: [bench({ note: '' })],
      }),
    ]),
  });
});
async function openWorkoutOptions(app: FitApp) {
  await openDetails(app);
  await button(app, app.t('history.options')).click();
  await button(app, app.t('history.deleteWorkout')).waitFor();
}
history('details-options', openWorkoutOptions);
history('details-share', async (app) => {
  await openWorkoutOptions(app);
  await button(app, app.t('history.shareWorkout')).click();
  await button(app, app.t('history.shareFile')).waitFor();
});
history('dialog-share-failed', async (app) => {
  await openWorkoutOptions(app);
  await button(app, app.t('history.shareWorkout')).click();
  await button(app, app.t('history.shareFile')).click();
  await dialog(app, 'share-failed-notice');
});
history('dialog-delete', async (app) => {
  await openWorkoutOptions(app);
  await button(app, app.t('history.deleteWorkout')).click();
  await text(app, app.t('history.deleteTitle')).waitFor();
});
history('details-set', async (app) => {
  await openDetails(app);
  await button(app, pattern(app, 'live.expandNamed')).first().click();
  await button(app, app.t('live.openSetDetails', { set: 2 })).first().click();
  await app.page.getByTestId('set-details-sheet').first().waitFor();
});
async function openExerciseOptions(app: FitApp) {
  await openDetails(app);
  await button(app, pattern(app, 'live.moreOptions')).first().click();
  await text(app, app.t('live.exerciseOptions')).waitFor();
}
history('details-exercise-options', openExerciseOptions);
history('details-exercise-note', async (app) => {
  await openExerciseOptions(app);
  await button(app, app.t('live.viewNote')).click();
  await text(app, app.t('live.exerciseNote')).waitFor();
});
history('details-missing', async (app) => {
  await openHistory(app);
  await navigate(app, 'WorkoutDetails', { workoutId: 'gone' });
  await text(app, app.t('history.notFound')).waitFor();
});

// --- Editor: a new past workout ---

async function openSource(app: FitApp, options: OpenOptions = {}) {
  await openHistory(app, {
    seed: (seed) => {
      seed.workouts = timeline();
      seed.plans.push({ ...plan(1, 0), id: 'plan-empty', name: EMPTY_PLAN });
    },
    ...options,
  });
  await button(app, app.t('history.addPast')).click();
  await app.page.getByTestId('historical-workout-source-chooser').waitFor();
}
async function openRoutines(app: FitApp, options: OpenOptions = {}) {
  await openSource(app, options);
  await button(app, app.t('history.fromRoutine')).click();
  await button(app, app.t('history.backToEdit')).waitFor();
}
history('new-source', (app) => openSource(app));
history('new-source-routines', (app) => openRoutines(app));
history('new-source-none', (app) => openRoutines(app, { data: 'empty', seed: undefined }));
history('new-source-plan-empty', async (app) => {
  await openRoutines(app);
  await button(app, app.t('history.chooseFromPlan', { name: EMPTY_PLAN })).click();
  await text(app, app.t('history.planEmpty')).waitFor();
});
async function openBlank(app: FitApp) {
  await openSource(app);
  await button(app, app.t('history.blank')).click();
  await app.page.getByTestId('history-workout-editor').waitFor();
}
const pickField = (app: FitApp, label: 'history.date' | 'history.startTime' | 'history.endTime', required = false) =>
  button(app, app.t(required ? 'history.selectFieldRequired' : 'history.selectField', { label: app.t(label) })).click();
const savePicker = async (app: FitApp) => {
  await button(app, app.t('history.savePicker')).click();
  await button(app, app.t('history.savePicker')).waitFor({ state: 'detached' });
};
history('new-blank', async (app) => {
  await openBlank(app);
  // Below the fold it is the same as `edit`.
  await app.capture({ scroll: 'current' });
});
// --- Editor: an existing workout ---

async function openEditor(app: FitApp, options: OpenOptions = {}) {
  await openDetails(app, options);
  await button(app, app.t('history.options')).click();
  await button(app, app.t('history.editWorkout')).click();
  await app.page.getByTestId('history-workout-editor').waitFor();
}
history('edit', (app) => openEditor(app));
/** Capture just the viewport around the line that makes a state differ from `edit`. */
async function showLine(app: FitApp, line: string | Locator) {
  const target = typeof line === 'string' ? text(app, line).first() : line;
  await target.waitFor();
  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await app.capture({ scroll: 'current' });
}
history('edit-imperial', async (app) => {
  await openEditor(app, { seed: (seed) => { seed.workouts = timeline(); seed.preferences.units = 'imperial'; } });
  await showLine(app, app.t('live.columnPrevious'));
});
history('edit-type-sheet', async (app) => {
  await openEditor(app);
  await button(app, app.t('history.chooseType')).click();
  await dialog(app, 'history-type-sheet');
  await app.capture({ scroll: 'current' });
});
for (const [name, field] of [['date', 'history.date'], ['start-time', 'history.startTime'], ['end-time', 'history.endTime']] as const) {
  history(`edit-picker-${name}`, async (app) => {
    await openEditor(app);
    await pickField(app, field);
    await dialog(app, 'history-date-time-picker-surface');
    // Wheels are scrollers, which a full capture would wind back to their first value.
    await app.capture({ scroll: 'current' });
  });
}
history('edit-future-error', async (app) => {
  await openEditor(app);
  await pickField(app, 'history.date');
  // Today is the 23rd; the 30th of the same month is in the future.
  await app.page.getByTestId('history-date-picker').getByText('30', { exact: true }).click();
  await savePicker(app);
  await showLine(app, app.page.getByRole('alert').first());
});
history('edit-save-failed', async (app) => {
  await openEditor(app);
  await app.page.getByRole('textbox', { name: app.t('history.workoutName'), exact: true }).fill(ROUTINE_NAMES[1]);
  await failWrites(app.page, '@forge/completed-workouts');
  await button(app, app.t('history.saveWorkout')).click();
  await app.page.getByTestId('save-implausible-values-confirmation').getByRole('button', { name: app.t('history.saveAnyway'), exact: true }).click();
  await showLine(app, app.t('history.saveFailed'));
});
history('edit-attribute-add', async (app) => {
  await openEditor(app);
  await button(app, app.t('history.addAttribute')).click();
  await app.page.getByTestId('attribute-editor-icon-preview').waitFor();
});
async function editAttribute(app: FitApp) {
  await openEditor(app);
  await button(app, app.t('common.editNamedAttribute', { name: 'Gym and platform number' })).click();
  await app.page.getByTestId('attribute-editor-icon-preview').waitFor();
}
history('edit-attribute', editAttribute);
history('dialog-unusual-values', async (app) => {
  await openEditor(app);
  await app.page.getByRole('textbox', { name: app.t('history.workoutName'), exact: true }).fill(ROUTINE_NAMES[1]);
  await button(app, app.t('history.saveWorkout')).click();
  await dialog(app, 'save-implausible-values-confirmation');
});
history('dialog-discard', async (app) => {
  await openEditor(app);
  await app.page.getByRole('textbox', { name: app.t('history.workoutName'), exact: true }).fill(ROUTINE_NAMES[1]);
  await button(app, app.t('history.cancelEditing')).click();
  await dialog(app, 'discard-history-workout-confirmation');
});
history('edit-missing', async (app) => {
  await openHistory(app);
  await navigate(app, 'HistoryWorkoutEditor', { mode: 'edit', workoutId: 'gone' });
  await text(app, app.t('history.notFound')).waitFor();
});

// --- Editor: the live workout ---

history('edit-live', async (app) => {
  await openLive(app, {
    workout: () => liveWorkout(recorded(), { attributes: { ...ATTRIBUTES }, attributeIcons: { ...ATTRIBUTE_ICONS } }),
  });
  await button(app, app.t('live.editLiveWorkout')).click();
  await app.page.getByTestId('active-workout-editor').waitFor();
  await button(app, pattern(app, 'live.expandNamed')).first().click();
  await showLine(app, app.page.getByTestId('active-workout-editor').getByText(app.t('live.columnPrevious'), { exact: true }).first());
});

// --- Share card ---

/** More exercises and sets than the card lists, so both "more" lines show. */
const long = () =>
  detail({
    exercises: [
      ...recorded(),
      ...Array.from({ length: 12 }, () => bench({ note: '' })),
    ].map((exercise, index) =>
      index ? exercise : { ...exercise, sets: Array.from({ length: 12 }, () => set('1234.5', '10', { completed: true })) },
    ),
  });
async function openShare(app: FitApp, options: OpenOptions = {}, id = 'detail') {
  await openDetails(app, options);
  await navigate(app, 'WorkoutShareImage', { workoutId: id });
  await app.page.getByTestId('workout-share-card').waitFor();
}
const level = (app: FitApp, key: 'share.compact' | 'share.detailed') =>
  app.page.getByRole('radio', { name: app.t(key), exact: true }).click();
history('share', (app) => openShare(app));
history('share-compact', async (app) => {
  await openShare(app);
  await level(app, 'share.compact');
});
history('share-detailed', async (app) => {
  await openShare(app, { seed: only(() => [long()]) });
  await level(app, 'share.detailed');
});
history('share-imperial', async (app) => {
  await openShare(app, { seed: (seed) => { seed.workouts = timeline(); seed.preferences.units = 'imperial'; } });
  await level(app, 'share.detailed');
  await app.capture({ scroll: 'current' });
});
history('share-missing', async (app) => {
  await openDetails(app);
  await navigate(app, 'WorkoutShareImage', { workoutId: 'gone' });
  await text(app, app.t('share.notFound')).waitFor();
});
