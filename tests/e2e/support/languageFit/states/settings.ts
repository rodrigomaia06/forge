/**
 * The Settings area: the root, General with every picker, Backup and export with its sheets and dialogs, the logs,
 * About, file and CSV import, measurements and workout types. Files to import are built here or read from the CSV
 * fixtures. Backup rows and Manage backups are hidden on web, so they have no states.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';

import { taxonomyText } from '../../../../../src/i18n/taxonomy';
import { MEASUREMENTS, plan, ROUTINE_NAMES, SEEDED_NAMES, workout, type Seed } from '../seed';
import { failWrites, type FitApp, type OpenOptions } from '../state';
import { button, onePage, openTab, swipeLeft } from './plans';

type Steps = (app: FitApp) => Promise<unknown>;

export const openSettingsRow = async (app: FitApp, key: Parameters<FitApp['t']>[0]) => {
  await app.page.getByTestId('settings-scroll').getByText((app.t as (key: string) => string)(key as string), { exact: true }).click();
};
const t = (app: FitApp, key: string, params?: Record<string, string | number>) =>
  (app.t as (key: string, params?: Record<string, string | number>) => string)(key, params);
const byId = (app: FitApp, testID: string) => app.page.getByTestId(testID);
const wait = (app: FitApp, testID: string) => byId(app, testID).waitFor();
const press = (app: FitApp, key: string, params?: Record<string, string | number>) => button(app.page, t(app, key, params)).click();
/** A label with these placeholders, whatever the app puts in them (counts, dates). */
const labelled = (app: FitApp, key: string, open: string[], given: Record<string, string> = {}) => {
  const text = t(app, key, { ...given, ...Object.fromEntries(open.map((name) => [name, 987654])) });
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/987[\s.,]?654/g, '.+').replace(/\s/g, '\\s')}$`);
};
/** A row or button found by the text it shows, on the topmost screen. */
const pressText = (app: FitApp, key: string) => app.page.getByText(t(app, key), { exact: true }).last().click();

const WALK = [
  'settings/general', 'settings/logs', 'settings/types',
  'settings/backup-csv-detected-issues', 'settings/backup-csv-detected-skipped',
];
function settings(name: string, after: Steps, options: OpenOptions = {}) {
  onePage(`settings/${name}`, 'settings', WALK, async (app) => {
    await app.open(options);
    await openTab(app, 'common.settings');
    await after(app);
  });
}

const logsOn = (seed: Seed) => { seed.preferences.logsEnabled = true; };

settings('root-logs', (app) => wait(app, 'settings-scroll'), { seed: logsOn });

// --- General ---
function general(name: string, after: Steps = async () => {}, seed?: (seed: Seed) => void) {
  settings(`general${name}`, async (app) => {
    await openSettingsRow(app, 'settings.general');
    await wait(app, 'general-settings-scroll');
    await after(app);
  }, { seed });
}
general('', undefined, (seed) => { seed.preferences.unfinishedWorkoutReminderEnabled = true; });
const search = (app: FitApp) => app.page.getByLabel(t(app, 'settings.searchSettings'), { exact: true });
general('-search-none', (app) => search(app).fill('zzzz'));
general('-interface-language', async (app) => {
  await byId(app, 'interface-language-row').click();
  await wait(app, 'interface-language-sheet');
});
general('-exercise-language', async (app) => {
  await byId(app, 'exercise-language-row').click();
  await wait(app, 'exercise-language-sheet');
});
for (const [name, key, sheet] of [
  ['default-rest', 'settings.defaultRestTime', 'default-rest-sheet'],
  ['remind-after', 'settings.remindAfter', 'reminder-sheet'],
] as const) {
  general(`-${name}`, async (app) => {
    await pressText(app, key);
    await wait(app, sheet);
  }, (seed) => { seed.preferences.unfinishedWorkoutReminderEnabled = true; });
}
for (const section of ['language', 'units', 'bodyweight', 'restAlert', 'reminders']) {
  general(`-about-${section}`, async (app) => {
    await press(app, 'common.aboutNamed', { name: t(app, `settings.${section}`) });
    await wait(app, 'forge-balloon');
    await app.capture({ scroll: 'current' });
  });
}
general('-save-failed', async (app) => {
  await failWrites(app.page, '@forge/settings-preferences');
  await app.page.getByRole('switch', { name: t(app, 'settings.sound'), exact: true }).click();
  await byId(app, 'settings-save-error').scrollIntoViewIfNeeded();
  await app.capture({ scroll: 'current' });
});

// --- Backup and export ---
function backup(name: string, after: Steps = async () => {}, options: OpenOptions = {}) {
  settings(`backup${name}`, async (app) => {
    await openSettingsRow(app, 'settings.backupExport');
    await app.page.getByText(t(app, 'dataTransfer.exportData'), { exact: true }).waitFor();
    await after(app);
  }, options);
}
backup('', undefined, {
  seed: (seed) => { seed.extra = { '@forge/backup-history-v1': { lastExportAt: Date.UTC(2026, 8, 2, 9) } }; },
});
backup('-about', async (app) => {
  await press(app, 'common.aboutNamed', { name: t(app, 'dataTransfer.dataTransfer') });
  await wait(app, 'forge-balloon');
});
backup('-export-summary-none', async (app) => {
  await pressText(app, 'dataTransfer.exportSummary');
  const boxes = app.page.getByRole('dialog').getByRole('checkbox');
  await boxes.first().waitFor();
  for (const box of await boxes.all()) await box.click();
});
backup('-export-failed', async (app) => {
  await app.page.evaluate(() => {
    URL.createObjectURL = () => { throw new Error('Storage is full'); };
  });
  await pressText(app, 'dataTransfer.exportData');
  await press(app, 'dataTransfer.exportSelectedData');
  await wait(app, 'backup-export-notice');
});
// The keyboard cannot hold, so its activation asks with the decision card.
const askToDelete = async (app: FitApp) => {
  await byId(app, 'delete-all-data-hold').press('Enter');
  await wait(app, 'delete-all-data-confirmation');
};
backup('-delete-confirm', askToDelete);
backup('-delete-done', async (app) => {
  await askToDelete(app);
  await byId(app, 'delete-all-data-confirmation').getByRole('button', { name: t(app, 'dataTransfer.deleteAllData'), exact: true }).click();
  await wait(app, 'delete-all-data-complete');
});

// --- Importing a Forge file ---
interface Transfer {
  share?: { kind: string; title: string; summary: string };
  selection?: Record<'workouts' | 'plans' | 'exercises' | 'workoutTypes' | 'measurements', boolean>;
  settings?: object;
  plans?: object;
  workouts?: object;
  customExercises?: object[];
}
const transferFile = (content: Transfer) => JSON.stringify({
  format: 'forge-data',
  version: 1,
  exportedAt: '2026-09-13T00:00:00.000Z',
  settings: { workoutTypes: [], dailyMeasurementDefinitions: [], dailyMeasurementEntries: [] },
  plans: { plans: [], standaloneRoutines: [] },
  workouts: { activeWorkout: null, completedWorkouts: [] },
  customExercises: [],
  ...content,
});

const NEW_ROUTINE = 'Single-leg stability and overhead mobility for the travelling week';
const NEW_EXERCISE = {
  id: 'custom-sled', name: 'Heavy sandbag shouldering with a pause at the lap', group: 'Sandbag', equipment: 'Sandbag',
  category: 'Strength', primaryMuscle: 'Glutes', secondaryMuscles: ['Lower back'], aliases: [], workoutTypeIds: ['strength'],
};
SEEDED_NAMES.push(NEW_ROUTINE, NEW_EXERCISE.name);

const newRoutine = { id: 'new-1', name: NEW_ROUTINE, type: 'Strength', exercises: [], createdAt: 0, updatedAt: 0 };
const fullDump = () => transferFile({
  settings: {
    workoutTypes: [{ id: 'custom-9', name: 'Hybrid strongman conditioning', color: '#8E6FD8', source: 'custom' }],
    dailyMeasurementDefinitions: [MEASUREMENTS[1]],
    dailyMeasurementEntries: [{ id: 'e1', definitionId: MEASUREMENTS[1].id, date: '2025-01-02', value: 90 }],
  },
  plans: { plans: [plan(1, 2)], standaloneRoutines: [newRoutine] },
  workouts: { activeWorkout: null, completedWorkouts: [workout('imported', 3, { name: NEW_ROUTINE })] },
  customExercises: [NEW_EXERCISE],
});
const shared = (content: Transfer, kind: string, title: string, summary: string) => transferFile({
  share: { kind, title, summary },
  selection: { workouts: false, plans: true, exercises: false, workoutTypes: false, measurements: false },
  ...content,
});
const sharedRoutine = (name = NEW_ROUTINE, id = 'new-1') => shared(
  { plans: { plans: [], standaloneRoutines: [{ ...newRoutine, id, name }] } },
  'routine', name, '1 exercise',
);

async function pickFile(app: FitApp, open: () => Promise<unknown>, name: string, mimeType: string, content: string) {
  const chooser = app.page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(content) });
}
const importForge = (app: FitApp, content: string) =>
  pickFile(app, () => pressText(app, 'dataTransfer.importData'), 'import.forge', 'application/json', content);
const sharedSheet = async (app: FitApp, content: string) => {
  await importForge(app, content);
  await button(app.page, t(app, 'dataTransfer.importSelectedData')).waitFor();
};

backup('-import-invalid-file', async (app) => {
  await importForge(app, 'not a backup');
  await wait(app, 'backup-export-notice');
});
backup('-import-incompatible', async (app) => {
  await importForge(app, '{"hello":"world"}');
  await wait(app, 'backup-export-notice');
});
backup('-shared-routine', (app) => sharedSheet(app, sharedRoutine()));
backup('-shared-plan', (app) => sharedSheet(app, shared(
  { plans: { plans: [{ ...plan(0, 2), id: 'other', name: NEW_ROUTINE }], standaloneRoutines: [] } },
  'plan', NEW_ROUTINE, '2 routines',
)));
backup('-shared-workout', (app) => sharedSheet(app, transferFile({
  share: { kind: 'workout', title: NEW_ROUTINE, summary: '4 exercises' },
  selection: { workouts: true, plans: false, exercises: false, workoutTypes: false, measurements: false },
  workouts: { activeWorkout: null, completedWorkouts: [workout('imported', 3, { name: NEW_ROUTINE })] },
})));
backup('-shared-exercise', (app) => sharedSheet(app, transferFile({
  share: { kind: 'exercise', title: NEW_EXERCISE.name, summary: '1 exercise' },
  selection: { workouts: false, plans: false, exercises: true, workoutTypes: false, measurements: false },
  customExercises: [NEW_EXERCISE],
})));
backup('-shared-imported', async (app) => {
  await sharedSheet(app, sharedRoutine());
  await press(app, 'dataTransfer.importSelectedData');
  await wait(app, 'data-merged-summary');
});

async function fullSelection(app: FitApp, content: string) {
  await importForge(app, content);
  await app.page.getByRole('checkbox').first().waitFor();
}
backup('-import-selection', (app) => fullSelection(app, fullDump()));
backup('-import-selection-empty', async (app) => {
  await importForge(app, transferFile({}));
  await app.page.getByText(t(app, 'dataTransfer.noImportable'), { exact: true }).waitFor();
});
const importAll = (app: FitApp) => button(app.page, labelled(app, 'dataTransfer.importItems', ['count'])).click();
backup('-import-selection-summary', async (app) => {
  await fullSelection(app, fullDump());
  await importAll(app);
  await wait(app, 'import-selection-summary');
});

// Same id as a saved item with other content: the app asks which to keep.
const conflicts = {
  routine: () => sharedRoutine(ROUTINE_NAMES[0], 'their-routine'),
  plan: () => shared(
    { plans: { plans: [{ ...plan(1, 1), id: 'their-plan' }], standaloneRoutines: [] } },
    'plan', plan(1, 1).name, '1 routine',
  ),
};
function conflict(name: string, content: () => string, after: Steps = async () => {}) {
  backup(`-conflict-${name}`, async (app) => {
    await importForge(app, content());
    await wait(app, 'import-conflict-screen');
    await after(app);
  });
}
conflict('routine', conflicts.routine);
conflict('plan', conflicts.plan);
conflict('updated', conflicts.routine, async (app) => {
  await press(app, 'dataTransfer.update');
  await wait(app, 'import-conflict-summary');
});
conflict('failed', conflicts.routine, async (app) => {
  await failWrites(app.page, '@forge/plans-v1');
  await press(app, 'dataTransfer.update');
  await wait(app, 'import-conflict-failed');
});

// --- CSV import ---
const fixture = (folder: string, name: string) => readFileSync(join(process.cwd(), 'tests/fixtures', folder, name), 'utf8');
const HEVY_HEADER = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe';
const CSV_SESSION = 'Lower body strength and conditioning before the training camp';
const CSV_EXERCISE = 'Zercher squat from pins with a three second pause';
SEEDED_NAMES.push(CSV_SESSION, CSV_EXERCISE);
const hevy = (reps: number) => [
  HEVY_HEADER,
  `${CSV_SESSION},2026-09-20 08:00:00,2026-09-20 09:00:00,Session note,${CSV_EXERCISE},,Exercise note,0,normal,50,${reps},,,8`,
  `${CSV_SESSION},2026-09-20 08:00:00,2026-09-20 09:00:00,Session note,Bench Press (Barbell),,,0,normal,80,${reps},,,`,
  `Broken,2026-09-21 08:00:00,2026-09-21 09:00:00,,Mystery Lift,,,0,normal,bad,8,,,`,
].join('\n');

function csv(name: string, after: Steps) {
  backup(`-csv${name}`, async (app) => {
    await pressText(app, 'dataTransfer.importOtherApp');
    await wait(app, 'csv-import-screen');
    await after(app);
  });
}
/** Source buttons carry brand names, the same in every language. */
const pickCsv = async (app: FitApp, source: 'Hevy' | 'Strong' | 'FitNotes' | 'FitNotes iOS', content: string) => {
  await pickFile(app, () => app.page.getByRole('button', { name: source }).first().click(), 'workouts.csv', 'text/csv', content);
  await app.page.getByRole('button', { name: t(app, 'dataTransfer.continueImport'), exact: true }).waitFor();
};
const next = (app: FitApp) => press(app, 'dataTransfer.continueImport');

csv('', async () => {});
csv('-unit-choice', async (app) => {
  await pickCsv(app, 'Strong', fixture('csv-import', 'strong-classic-sample.csv'));
  await app.page.getByRole('button', { name: t(app, 'dataTransfer.chooseWeightUnit') }).first().click();
  await app.page.getByRole('dialog').first().waitFor();
});
csv('-detected-skipped', (app) => pickCsv(app, 'Strong', fixture('import-compat', 'strong-rest-timer-semicolon.csv')));
csv('-detected-issues', (app) => pickCsv(app, 'Strong', fixture('import-compat', 'strong-malformed-rows.csv')));
csv('-wrong-file', async (app) => {
  await pickFile(app, () => app.page.getByRole('button', { name: 'Hevy' }).first().click(), 'workouts.csv', 'text/csv', 'a,b\n1,2');
  await app.page.getByText(t(app, 'dataTransfer.couldNotImport'), { exact: true }).waitFor();
});

async function toMatches(app: FitApp, content = hevy(8)) {
  await pickCsv(app, 'Hevy', content);
  const exclude = app.page.getByRole('checkbox');
  if (await exclude.count()) await exclude.first().click();
  await next(app);
  await app.page.getByText(CSV_EXERCISE).first().waitFor();
}
csv('-matches', toMatches);
csv('-match-choices', async (app) => {
  await toMatches(app);
  await app.page.getByRole('button', { name: CSV_EXERCISE }).first().click();
  await app.page.getByRole('dialog').first().waitFor();
});
async function toSessions(app: FitApp, content = hevy(8)) {
  await toMatches(app, content);
  await app.page.getByRole('button', { name: CSV_EXERCISE }).first().click();
  await press(app, 'dataTransfer.keepAsCustom', { name: CSV_EXERCISE });
  await next(app);
}
/** The footer button of the sessions step is the last button on the screen. */
const review = (app: FitApp) => byId(app, 'csv-import-screen').getByRole('button').last().click();
csv('-sessions', toSessions);
csv('-confirm', async (app) => {
  await toSessions(app);
  await review(app);
  await wait(app, 'csv-import-confirmation');
});
const confirmImport = (app: FitApp) => byId(app, 'csv-import-confirmation').getByRole('button').last().click();
csv('-result', async (app) => {
  await toSessions(app);
  await review(app);
  await confirmImport(app);
  await app.page.getByText(t(app, 'dataTransfer.importComplete'), { exact: true }).waitFor();
});
csv('-commit-failed', async (app) => {
  await toSessions(app);
  await review(app);
  await failWrites(app.page, '@forge/completed-workouts');
  await confirmImport(app);
  await app.page.getByText(t(app, 'dataTransfer.couldNotImport'), { exact: true }).waitFor();
});
/** Import once, then pick the same session with other reps, so the app asks what to do with it. */
async function again(app: FitApp) {
  await toSessions(app);
  await review(app);
  await confirmImport(app);
  await press(app, 'common.done');
  await pressText(app, 'dataTransfer.importOtherApp');
  await pickCsv(app, 'Hevy', hevy(10));
  const exclude = app.page.getByRole('checkbox');
  if (await exclude.count()) await exclude.first().click();
  await next(app);
  if (!(await app.page.getByRole('button', { name: new RegExp(t(app, 'dataTransfer.keepExistingSession')) }).count())) await next(app);
}
csv('-sessions-existing', again);
csv('-session-choice', async (app) => {
  await again(app);
  await button(app.page, new RegExp(t(app, 'dataTransfer.keepExistingSession'))).first().click();
  await app.page.getByRole('dialog').first().waitFor();
});

// --- Logs ---
const KINDS = ['app-opened', 'data-exported', 'data-imported', 'backup-created', 'backup-restored', 'operation-failed'];
const events = (kinds: string[]) => ({
  '@forge/diagnostics-v1': [
    ...kinds.map((kind, i) => ({ id: `log-${i}`, at: Date.UTC(2026, 8, 23 - i * 3, 9), kind })),
    ...(kinds.length ? [{ id: 'log-full', at: Date.UTC(2026, 6, 1, 9), kind: 'operation-failed', detail: 'icloud-no-space' }] : []),
  ],
});
function logs(name: string, kinds: string[], after: Steps = async () => {}) {
  settings(`logs${name}`, async (app) => {
    await openSettingsRow(app, 'settings.logs');
    await app.page.getByText(t(app, 'dataTransfer.exportLogs'), { exact: true }).waitFor();
    await after(app);
  }, { seed: (seed) => { logsOn(seed); seed.extra = events(kinds); } });
}
logs('', KINDS);
logs('-empty', []);
logs('-filter', KINDS, async (app) => {
  await pressText(app, 'dataTransfer.show');
  await wait(app, 'logs-filter-sheet');
});
// Every filter's "nothing of this kind" line, from a log that only holds another kind. Options follow the app's order.
const FILTERS = ['failures', 'app-opened', 'data-exported', 'data-imported', 'backup-created', 'backup-restored'];
for (const [index, name] of FILTERS.entries()) {
  logs(`-filter-none-${name}`, [name === 'data-exported' ? 'app-opened' : 'data-exported'], async (app) => {
    await pressText(app, 'dataTransfer.show');
    await byId(app, 'logs-filter-sheet').getByRole('radio').nth(index + 1).click();
    await byId(app, 'logs-filter-sheet').waitFor({ state: 'detached' });
    await app.capture({ scroll: 'current' });
  });
}
logs('-copied', KINDS, async (app) => {
  // Headless browsers may refuse the clipboard; the check is only of the "copied" state.
  await app.page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
  });
  await pressText(app, 'dataTransfer.copyAllLogs');
  await app.page.getByText(t(app, 'dataTransfer.copied'), { exact: true }).waitFor();
  await app.capture({ scroll: 'current' });
});
logs('-clear-confirm', KINDS, async (app) => {
  await pressText(app, 'dataTransfer.clearLogs');
  await wait(app, 'clear-logs-confirmation');
});
logs('-export-failed', KINDS, async (app) => {
  await app.page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new Error('No share')) });
  });
  await pressText(app, 'dataTransfer.exportLogs');
  await wait(app, 'logs-export-notice');
});

// --- About ---
function about(name: string, after: Steps = async () => {}, seed?: (seed: Seed) => void) {
  settings(`about${name}`, async (app) => {
    await openSettingsRow(app, 'settings.about');
    await wait(app, 'about-build-version');
    await after(app);
  }, { seed });
}
const tapLogo = async (app: FitApp) => {
  for (let i = 0; i < 3; i += 1) await press(app, 'dataTransfer.forgeLogo');
  await wait(app, 'logs-toggle-notice');
};
about('');
about('-logs-shown', tapLogo);
about('-logs-hidden', tapLogo, logsOn);
about('-logs-failed', async (app) => {
  await failWrites(app.page, '@forge/settings-preferences');
  await tapLogo(app);
});

// --- Measurements ---
function measurements(name: string, after: Steps = async () => {}, options: OpenOptions = {}) {
  settings(`measurements${name}`, async (app) => {
    await openSettingsRow(app, 'settings.measurements');
    await button(app.page, t(app, 'measurements.addMeasure')).first().waitFor();
    await after(app);
  }, options);
}
const onlyEntries = (count: number) => (seed: Seed) => {
  seed.preferences.dailyMeasurementEntries = seed.preferences.dailyMeasurementEntries
    ?.filter((entry) => entry.definitionId === MEASUREMENTS[0].id)
    .slice(0, count);
};
const choose = (app: FitApp, index: number) =>
  app.page.getByRole('radio', { name: `${MEASUREMENTS[index].name}, ${MEASUREMENTS[index].unit}`, exact: true }).click();
measurements('-large-values', (app) => choose(app, 2));
measurements('-empty', undefined, { data: 'empty' });
measurements('-one-entry', undefined, { seed: onlyEntries(1) });
measurements('-no-entries', (app) => choose(app, 1), { seed: onlyEntries(3) });
measurements('-all-records', async (app) => {
  await press(app, 'measurements.showAllRecords', { count: 120 });
  // The list renders rows as it scrolls, so scroll until the button under the last record is on screen.
  const fewer = app.page.getByRole('button', { name: t(app, 'measurements.showFewerRecords') });
  // Mobile WebKit has no mouse wheel.
  for (let i = 0; i < 25; i += 1) {
    await byId(app, 'measurement-history-list').evaluate((list) => { list.scrollTop = list.scrollHeight; });
    await app.page.waitForTimeout(60);
  }
  await expect(fewer).toBeInViewport();
  await app.capture({ scroll: 'current' });
});
measurements('-edit', async (app) => {
  await press(app, 'measurements.edit');
  await button(app.page, t(app, 'measurements.deleteNamed', { name: MEASUREMENTS[0].name })).waitFor();
});
measurements('-delete-confirm', async (app) => {
  await press(app, 'measurements.edit');
  await press(app, 'measurements.deleteNamed', { name: MEASUREMENTS[1].name });
  await app.page.getByText(t(app, 'measurements.deleteTitle'), { exact: true }).waitFor();
});
async function record(app: FitApp) {
  await press(app, 'measurements.record');
  await button(app.page, t(app, 'measurements.save')).waitFor();
}
const valueField = (app: FitApp) => app.page.getByRole('dialog').getByRole('textbox').first();
measurements('-record', async (app) => { await choose(app, 1); await record(app); });
measurements('-record-discard', async (app) => {
  await record(app);
  await valueField(app).fill('99');
  await press(app, 'measurements.closeRecord');
  await app.page.getByText(t(app, 'common.discardChangesTitle'), { exact: true }).waitFor();
});
measurements('-record-failed', async (app) => {
  await record(app);
  await failWrites(app.page, '@forge/settings-preferences');
  await valueField(app).fill('99');
  await press(app, 'measurements.save');
  await wait(app, 'measurement-save-error');
});
async function addMeasure(app: FitApp) {
  await button(app.page, t(app, 'measurements.addMeasure')).first().click();
  await app.page.getByLabel(t(app, 'measurements.measureName'), { exact: true }).waitFor();
}
measurements('-add', addMeasure);

// --- Workout types ---
const HIDDEN = (seed: Seed) => {
  seed.preferences.workoutTypes = [
    ...(seed.preferences.workoutTypes ?? []),
    { id: 'olympic-weightlifting', name: 'Olympic weightlifting', color: '#7C8CF8', source: 'builtIn', hidden: true },
  ];
};
const UNUSED = 'Rowing ergometer intervals and technique';
SEEDED_NAMES.push(UNUSED);
const unused = (seed: Seed) => {
  seed.preferences.workoutTypes = [...(seed.preferences.workoutTypes ?? []), { id: 'custom-unused', name: UNUSED, color: '#3D9DB0', source: 'custom' }];
};
function types(name: string, after: Steps = async () => {}, seed?: (seed: Seed) => void) {
  settings(`types${name}`, async (app) => {
    await openSettingsRow(app, 'settings.workoutTypes');
    await wait(app, 'workout-types-scroll');
    await after(app);
  }, { seed });
}
const CUSTOM = 'Hybrid strongman conditioning';
const builtIn = (app: FitApp) => taxonomyText(app.t, 'workoutTypes', 'Strength');
types('', undefined, HIDDEN);
for (const [name, key, type] of [
  ['delete', 'workoutTypeEditor.deleteNamed', UNUSED],
  ['hide', 'workoutTypeEditor.hideNamed', CUSTOM],
] as const) {
  const reveal = async (app: FitApp) => {
    await swipeLeft(app.page, button(app.page, t(app, 'workoutTypeEditor.rowLabel', { name: type })));
    await button(app.page, t(app, key, { name: type })).waitFor();
  };
  types(`-swipe-${name}`, async (app) => {
    await reveal(app);
    await app.capture({ scroll: 'current' });
  }, unused);
  types(`-${name}-confirm`, async (app) => {
    await reveal(app);
    // WebKit never reports the revealed button as stable.
    await button(app.page, t(app, key, { name: type })).dispatchEvent('click');
    await wait(app, 'workout-type-removal-confirmation');
  }, unused);
}
const openType = (app: FitApp, name: string) => press(app, 'workoutTypeEditor.rowLabel', { name });
async function newType(app: FitApp) {
  await press(app, 'workoutTypeEditor.add');
  await app.page.getByLabel(t(app, 'workoutTypeEditor.nameField'), { exact: true }).waitFor();
}
types('-new-discard', async (app) => {
  await newType(app);
  await app.page.getByLabel(t(app, 'workoutTypeEditor.nameField'), { exact: true }).fill('Rowing');
  await press(app, 'workoutTypeEditor.cancelNew');
  await wait(app, 'discard-workout-type-confirmation');
});
types('-new-save-failed', async (app) => {
  await newType(app);
  await app.page.getByLabel(t(app, 'workoutTypeEditor.nameField'), { exact: true }).fill('Rowing');
  await failWrites(app.page, '@forge/settings-preferences');
  await button(app.page, t(app, 'workoutTypeEditor.save')).first().click();
  await app.page.getByRole('alert').first().waitFor();
});
types('-builtin', (app) => openType(app, builtIn(app)));
types('-unused', (app) => openType(app, UNUSED), unused);
types('-editor-hide-confirm', async (app) => {
  await openType(app, CUSTOM);
  await press(app, 'workoutTypeEditor.hideType');
  await wait(app, 'workout-type-editor-removal-confirmation');
});
types('-color', async (app) => {
  await openType(app, builtIn(app));
  await press(app, 'workoutTypeEditor.colorRow');
  await wait(app, 'custom-workout-type-color-picker');
});
types('-icon', async (app) => {
  await openType(app, builtIn(app));
  await press(app, 'workoutTypeEditor.iconRow');
  await wait(app, 'workout-type-icon-grid');
});
for (const [name, key] of [['workouts', 'workoutTypeEditor.savedWorkoutsUsing'], ['routines', 'workoutTypeEditor.routinesUsing']] as const) {
  types(`-usage-${name}`, async (app) => {
    await openType(app, CUSTOM);
    await button(app.page, labelled(app, key, ['count'], { name: CUSTOM })).click();
    await wait(app, 'workout-type-usage-list');
  });
}
