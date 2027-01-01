/**
 * The Dashboard area: every tile kind with each setting value the app offers, with data and without, edit mode and
 * the More tiles list, each tile's settings sheet, the start-workout sheets and dialogs, Calendar and the muscle
 * heatmap page. One dashboard may hold several copies of a kind to show its settings side by side.
 */
import type { Page } from '@playwright/test';

import type { DashboardTileConfig, DashboardTileKind, DashboardTileSettings } from '../../../../../src/state/dashboardLayout';
import { daysAgo, LONG_WORKOUT, MEASUREMENTS, PLAN_NAMES, workout, type Seed } from '../seed';
import { failWrites, state, type FitApp, type OpenOptions } from '../state';

let copies = 0;
/** A visible tile. Each copy has its own id, so one kind can appear several times. */
function tile(kind: DashboardTileKind, settings?: DashboardTileSettings): DashboardTileConfig {
  copies += 1;
  const id = kind === 'measurement' ? `measurement:${copies}` : kind === 'measurements' ? `measurements:${copies}` : `${kind}-${copies}`;
  return { id, kind, visible: true, settings };
}

const MUSCLES = ['hipflexors', 'lowerback', 'upperback', 'frontdelts', 'hamstrings', 'adductors', 'abductors', 'reardelts', 'forearms', 'obliques'];
const NOTE =
  'Deload week: keep two reps in reserve on every set, film the heavy singles and book the physio for the left shoulder before Friday.';
const SUMMARY: DashboardTileKind[] = ['start', 'week', 'training-time', 'last-workout'];
const CHARTS: DashboardTileKind[] = ['volume', 'rest-stats', 'muscle-balance', 'consistency', 'streak', 'muscle-heatmap'];
/** One of every kind, at its defaults, with long settings where a kind has none. */
const everyKind = () => [
  ...[...SUMMARY, ...CHARTS].map((kind) => tile(kind)),
  tile('measurement', { measurementId: MEASUREMENTS[1].id }),
  tile('measurements', { measurementIds: MEASUREMENTS.map((item) => item.id) }),
  tile('note', { noteText: NOTE }),
  tile('calendar'),
];

/** A dashboard with exactly these tiles, built when the state runs. */
function tiles(name: string, make: () => DashboardTileConfig[], options: OpenOptions = {}, after?: (app: FitApp) => Promise<void>) {
  state(`dashboard/${name}`, 'dashboard', async (app) => {
    await app.open({
      ...options,
      seed: (seed) => {
        seed.layout = make();
        options.seed?.(seed);
      },
    });
    await after?.(app);
  });
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const startsWith = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
const tileName = (app: FitApp, kind: DashboardTileKind) => app.t(`dashboard.tile_${kind}` as 'dashboard.tile_note');

// --- Tiles with data ---
tiles('default', () => [tile('start'), tile('calendar'), tile('streak'), tile('consistency')]);
tiles('header-morning', () => [tile('week')], { hour: 8 });
tiles('header-evening', () => [tile('week')], { hour: 20 });
tiles('widgets-summary', () => SUMMARY.map((kind) => tile(kind)));
tiles('widgets-summary-empty', () => SUMMARY.map((kind) => tile(kind)), { data: 'empty' });
tiles('widget-start-standalone', () => [tile('start')], { seed: (seed) => { seed.plans = []; } });
tiles('widget-volume', () => [8, 12, 26].map((windowWeeks) => tile('volume', { windowWeeks })));
/** Keep only workouts at least this many days old. */
const olderThan = (days: number) => (seed: Seed) => {
  seed.workouts = seed.workouts.filter((item) => item.startedAt < daysAgo(days, 23));
};
tiles('widget-volume-idle', () => [tile('volume')], { seed: olderThan(3) });
tiles('widget-volume-idle-two-weeks', () => [tile('volume')], { seed: olderThan(12) });
tiles('widget-rest', () => [7, 30, 90].map((windowDays) => tile('rest-stats', { windowDays })));
tiles('widget-muscle-balance', () => [4, 8, 12].map((windowWeeks) => tile('muscle-balance', { windowWeeks })));
tiles('widget-muscle-balance-muscles', () => [tile('muscle-balance', { muscleFilter: MUSCLES })]);
tiles('widget-consistency', () => [8, 16, 26].map((windowWeeks) => tile('consistency', { windowWeeks })));
tiles('widget-streak', () => [
  tile('streak'),
  tile('streak', { weeklyTargetDefault: 7 }),
  tile('streak', { weeklyTargetDefault: 1, weeklyTargets: { Strength: 7, Calisthenics: 7, Mobility: 7, 'Hybrid strongman conditioning': 7 } }),
]);
tiles('widget-heatmap', () => [
  tile('muscle-heatmap', { windowDays: 7 }),
  tile('muscle-heatmap', { windowDays: 30, gender: 'female' }),
  tile('muscle-heatmap', { windowDays: 90 }),
]);
tiles('widget-measurement', () => [7, 30, 90].map((windowDays, i) => tile('measurement', { measurementId: MEASUREMENTS[i].id, windowDays })));
tiles(
  'widget-measurement-states',
  () => [
    tile('measurement', { measurementId: MEASUREMENTS[0].id }),
    tile('measurement', { measurementId: MEASUREMENTS[1].id }),
    tile('measurement', { measurementId: 'gone' }),
  ],
  {
    seed: (seed) => {
      // One value for the first metric, none for the second.
      seed.preferences.dailyMeasurementEntries = seed.preferences.dailyMeasurementEntries
        ?.filter((entry) => entry.definitionId === MEASUREMENTS[0].id)
        .slice(0, 1);
    },
  },
);
tiles('widget-measurement-save-failed', () => [tile('measurement', { measurementId: MEASUREMENTS[1].id })], {}, async (app) => {
  await failWrites(app.page, '@forge/settings-preferences');
  const name = MEASUREMENTS[1].name;
  await app.page.getByLabel(app.t('dashboard.recordValueLabel', { name }), { exact: true }).fill('98.5');
  await button(app.page, app.t('dashboard.recordPlaceholder', { name })).click();
  await app.page.getByRole('alert').waitFor();
});
tiles('widget-measurements', () => [7, 30, 90].map((windowDays) => tile('measurements', { windowDays, measurementIds: MEASUREMENTS.map((item) => item.id) })));
tiles(
  'widget-measurements-states',
  () => [tile('measurements'), tile('measurements', { measurementIds: [MEASUREMENTS[0].id, MEASUREMENTS[1].id] })],
  {
    seed: (seed) => {
      seed.preferences.dailyMeasurementEntries = seed.preferences.dailyMeasurementEntries
        ?.filter((entry) => entry.definitionId === MEASUREMENTS[0].id)
        .slice(0, 1);
    },
  },
);
tiles('widget-note', () => [tile('note'), tile('note', { noteText: NOTE })]);
tiles('widget-calendar', () => [tile('calendar')]);
tiles('widgets-charts-empty', () => CHARTS.map((kind) => tile(kind)), { data: 'empty' });
tiles('widgets-personal-empty', () => [tile('measurements'), tile('note'), tile('calendar')], { data: 'empty' });

tiles('dialog-suggestion-reason', () => [tile('start')], {}, async (app) => {
  const title = app.t('dashboard.tile_start');
  await button(app.page, app.t('common.aboutNamed', { name: title })).click();
  await app.page.getByTestId('forge-balloon').waitFor();
});

// --- Empty dashboard, edit mode, More tiles ---
tiles('empty', () => []);
tiles('edit-mode', everyKind, {}, (app) => button(app.page, app.t('dashboard.edit')).click());
tiles('edit-mode-empty', everyKind, { data: 'empty' }, (app) => button(app.page, app.t('dashboard.edit')).click());
tiles('edit-mode-more-tiles', () => [], {}, async (app) => {
  await button(app.page, app.t('dashboard.addWidgets')).click();
  await app.page.getByTestId('dashboard-hidden-tiles').waitFor();
});

// --- Tile settings sheets ---
function settings(name: string, kind: DashboardTileKind, make: () => DashboardTileConfig, options: OpenOptions = {}) {
  tiles(`settings-${name}`, () => [make()], options, async (app) => {
    await button(app.page, app.t('dashboard.edit')).click();
    await button(app.page, app.t('dashboard.tileSettings', { name: tileName(app, kind) })).click();
    await app.page.getByRole('dialog').first().waitFor();
  });
}
settings('volume', 'volume', () => tile('volume'));
settings('rest', 'rest-stats', () => tile('rest-stats'));
settings('muscle-balance', 'muscle-balance', () => tile('muscle-balance', { muscleFilter: ['chest', ...MUSCLES] }));
settings('consistency', 'consistency', () => tile('consistency'));
settings('streak', 'streak', () => tile('streak', { weeklyTargets: { Strength: 7, 'Physiotherapy rehabilitation': 2 } }));
settings('heatmap', 'muscle-heatmap', () => tile('muscle-heatmap'));
settings('measurement', 'measurement', () => tile('measurement', { measurementId: MEASUREMENTS[1].id }));
settings('measurements', 'measurements', () => tile('measurements', { measurementIds: [MEASUREMENTS[1].id] }));
settings('measurements-none', 'measurements', () => tile('measurements'), { data: 'empty' });
settings('measurement-none', 'measurement', () => tile('measurement', { measurementId: 'gone' }), { data: 'empty' });

// --- Starting a workout ---
async function openChooser(app: FitApp) {
  await button(app.page, app.t('dashboard.startWorkout')).first().click();
  await app.page.getByTestId('dashboard-workout-source-chooser').waitFor();
}
function chooser(name: string, options: OpenOptions, after?: (app: FitApp) => Promise<void>) {
  tiles(`start-${name}`, () => [tile('calendar')], options, async (app) => {
    await openChooser(app);
    await after?.(app);
  });
}
chooser('chooser', {});
const openMenu = (menu: 'common.routines' | 'common.plans') => (app: FitApp) =>
  button(app.page, startsWith(`${app.t(menu)},`)).click();
/** Few enough of both for each menu to open beside the tiles. */
const few = (seed: Seed) => {
  seed.plans = seed.plans.slice(0, 2).map((plan) => ({ ...plan, routines: plan.routines.slice(0, 2) }));
  seed.standaloneRoutines = seed.standaloneRoutines.slice(0, 2);
};
chooser('chooser-routines', {}, openMenu('common.routines'));
chooser('chooser-plans', {}, openMenu('common.plans'));
chooser('chooser-many-routines', {
  seed: (seed) => {
    seed.standaloneRoutines = [...seed.standaloneRoutines, ...seed.standaloneRoutines.map((item) => ({ ...item, id: `${item.id}-again` }))];
  },
}, openMenu('common.routines'));
chooser('chooser-few', { seed: few });
chooser('chooser-few-routines', { seed: few }, openMenu('common.routines'));
chooser('chooser-few-plans', { seed: few }, openMenu('common.plans'));
chooser('chooser-blank-only', { data: 'empty' });

const inProgress = (seed: Seed) => {
  seed.activeWorkout = workout('active', 0, { name: LONG_WORKOUT, completedAt: null });
};
/** A workout in progress opens on the Workout tab; go to the Dashboard by its dock tab. */
const toDashboard = (app: FitApp) => app.page.getByRole('tab', { name: app.t('common.dashboard'), exact: true }).click();
tiles('workout-in-progress', () => [tile('start'), tile('week')], { seed: inProgress }, toDashboard);
tiles('dialog-workout-in-progress', () => [tile('calendar')], { seed: inProgress }, async (app) => {
  await toDashboard(app);
  await openChooser(app);
  await button(app.page, app.t('dashboard.blank')).click();
  await app.page.getByTestId('resume-workout-notice').waitFor();
});
tiles('dialog-start-failed', () => [tile('calendar')], {}, async (app) => {
  await failWrites(app.page, '@forge/active-workout');
  await openChooser(app);
  await button(app.page, app.t('dashboard.blank')).click();
  await app.page.getByTestId('start-workout-error').waitFor();
});
tiles('sheet-day-workouts', () => [tile('week')], {}, async (app) => {
  await app.page.getByTestId('dashboard-week-labels').getByRole('button').first().click();
  await app.page.getByText(app.t('history.dayWorkouts'), { exact: true }).waitFor();
});

// --- Calendar ---
function calendar(name: string, options: OpenOptions, after?: (app: FitApp) => Promise<void>) {
  state(`dashboard/calendar-${name}`, 'dashboard', async (app) => {
    await app.open({ ...options, seed: (seed) => { seed.layout = [tile('calendar')]; } });
    await button(app.page, app.t('dashboard.openCalendar')).click();
    await app.page.getByRole('button', { name: app.t('history.calendarView', { view: app.t('history.viewMonth') }) }).waitFor();
    // The month grid mounts once the screen transition is idle, then scrolls to this month.
    await app.page.getByText(`${app.t('history.months').split(',')[8]} 2026`).waitFor();
    await after?.(app);
    // Months above and below repeat the same layout, so one image of the current position is enough.
    await app.capture({ scroll: 'current' });
  });
}
calendar('month', {});
calendar('empty', { data: 'empty' });
calendar('day-sheet', {}, async (app) => {
  const month = app.t('history.monthsInline').split(',')[8];
  await button(app.page, app.t('history.dayWorkout', { day: 21, month, name: 'Mobility' })).click();
  await app.page.getByText(app.t('history.dayWorkouts'), { exact: true }).waitFor();
});
state('dashboard/calendar-year', 'dashboard', async (app) => {
  await app.open({ seed: (seed) => { seed.layout = [tile('calendar')]; } });
  await button(app.page, app.t('dashboard.openCalendar')).click();
  await app.page.getByRole('button', { name: app.t('history.calendarView', { view: app.t('history.viewMonth') }) }).click();
  await app.page.getByText('2025', { exact: true }).waitFor();
});

// --- Muscle heatmap page ---
function heatmap(name: string, options: OpenOptions, edit = false) {
  tiles(`heatmap-${name}`, () => [tile('muscle-heatmap')], options, async (app) => {
    await button(app.page, app.t('dashboard.openHeatmap')).click();
    await button(app.page, app.t('dashboard.editView')).waitFor();
    if (edit) await button(app.page, app.t('dashboard.editView')).click();
  });
}
const view = (patch: Partial<NonNullable<Seed['preferences']['muscleHeatmap']>>) => (seed: Seed) => {
  seed.preferences.muscleHeatmap = { windowDays: 30, gender: 'male', breakdown: 'group', ...patch };
};
heatmap('detail', {});
heatmap('muscles-female', { seed: view({ breakdown: 'muscle', gender: 'female', windowDays: 90 }) });
heatmap('edit', {}, true);
heatmap('edit-muscles', { seed: view({ breakdown: 'muscle' }) }, true);
heatmap('empty', { data: 'empty' });

