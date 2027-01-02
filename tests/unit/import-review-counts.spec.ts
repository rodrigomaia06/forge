/** The review of a `.forge` file counts what the import then adds, in the native and the browser repository. */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as progress from '../../src/domain/exercises/progress';
import * as normalization from '../../src/data/dataTransferNormalization';
import * as transferPlans from '../../src/data/dataTransferPlans';
import * as importDiff from '../../src/data/importDiff';
import * as importReview from '../../src/data/importReview';
import * as sharedImport from '../../src/data/sharedImport';
import * as transferFormat from '../../src/data/transferFormat';
import * as unique from '../../src/data/uniqueById';
import { emptyImportSelection, filterTransferToSelection, transferItems } from '../../src/data/importSelection';
import { defaultSettingsPreferences } from '../../src/data/settingsDefaults';
import { translator } from '../../src/i18n/translate';

type State = { settings: any; plans: any; workouts: any; exercises: any[] };

/** One repository on top of the records of `state`, with only storage replaced. */
function repository(file: string, state: State) {
  const bridges: Record<string, unknown> = {
    '../domain/exercises/progress': progress,
    './dataTransferNormalization': normalization,
    './dataTransferPlans': transferPlans,
    './importDiff': importDiff,
    './importReview': importReview,
    './sharedImport': sharedImport,
    './transferFormat': transferFormat,
    './uniqueById': unique,
    '../i18n/translate': { currentTranslate: () => translator('en') },
    './persistenceLifecycle': { notifyPersistenceRewrite: () => undefined },
    './exerciseRepository': { loadCustomExercises: async () => state.exercises, saveCustomExercises: async () => undefined },
    './plansRepository': { loadPlansState: async () => state.plans, savePlansState: async () => undefined },
    './settingsRepository': { loadSettingsPreferences: async () => state.settings, saveSettingsPreferences: async () => undefined },
    './workoutRepository': {
      loadWorkoutState: async () => state.workouts,
      saveCompletedWorkouts: async () => undefined,
      saveActiveWorkout: async () => undefined,
    },
    './database': {
      withDatabaseMaintenance: (operation: (db: unknown) => unknown) => operation({
        withTransactionAsync: (run: () => unknown) => run(),
        runAsync: async () => undefined,
      }),
    },
  };
  const exports: any = {};
  runInNewContext(
    ts.transpileModule(readFileSync(`src/data/${file}`, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports, require: (name: string) => bridges[name] ?? {}, Set, Map, Date, JSON },
  );
  return exports;
}

const workout = (id: string, name: string) => ({ id, name, type: 'Strength', note: '', startedAt: 1, completedAt: 2, exercises: [] });
const routine = (id: string, name: string) => ({ id, name, type: 'Strength', exercises: [], createdAt: 0, updatedAt: 0 });
const plan = (id: string, name: string, routines: unknown[]) => ({ id, name, createdAt: 0, updatedAt: 0, routines });
const exercise = (id: string, name: string) => ({ id, name, group: name, equipment: 'Barbell', category: 'Chest', primaryMuscle: 'Chest', secondaryMuscles: [], aliases: [], workoutTypeIds: [] });
const type = (id: string, name: string) => ({ id, name });
const measure = (id: string, name: string) => ({ id, name, unit: 'cm' });
const entry = (id: string, definitionId: string, date: string) => ({ id, definitionId, date, value: '80' });
const settings = (workoutTypes: unknown[], dailyMeasurementDefinitions: unknown[], dailyMeasurementEntries: unknown[]) =>
  ({ ...defaultSettingsPreferences, workoutTypes, dailyMeasurementDefinitions, dailyMeasurementEntries });

const device = (): State => ({
  settings: settings([type('t1', 'Strength')], [measure('d1', 'Waist')], [entry('n1', 'd1', '2026-09-01')]),
  plans: {
    plans: [plan('p1', 'Plan A', [{ ...routine('r1', 'Routine A'), planId: 'p1' }])],
    standaloneRoutines: [routine('r2', 'Routine E')],
  },
  workouts: { activeWorkout: workout('live', 'Now'), completedWorkouts: [workout('w1', 'Push')] },
  exercises: [exercise('e1', 'Sled')],
});
const transfer = (records: Partial<State>, share?: unknown): any => ({
  format: 'forge-data', version: 1, exportedAt: '2026-09-13T00:00:00.000Z',
  settings: settings([], [], []),
  plans: { plans: [], standaloneRoutines: [] },
  workouts: { activeWorkout: null, completedWorkouts: [] },
  customExercises: records.exercises ?? [],
  ...Object.fromEntries(Object.entries(records).filter(([key]) => key !== 'exercises')),
  ...(share ? { share } : {}),
});

/** Every record of the device again, each with some other id where the import matches by content or name. */
const sameRecords = () => transfer({
  settings: settings([type('t1', 'Strength')], [measure('dx', 'waist')], [entry('nx', 'dx', '2026-09-01')]),
  plans: {
    plans: [plan('px', 'Plan A', [routine('rx', 'Routine A')])],
    standaloneRoutines: [routine('ry', 'Routine E')],
  },
  workouts: { activeWorkout: workout('other', 'Later'), completedWorkouts: [workout('w1', 'Push')] },
  exercises: [exercise('e1', 'Sled')],
});
/** One or more new records in each category beside one that is on the device. */
const mixedRecords = () => transfer({
  settings: settings(
    [type('t1', 'Strength'), type('t2', 'Yoga')],
    [measure('dx', 'Waist'), measure('d2', 'Hips')],
    [entry('nx', 'dx', '2026-09-01'), entry('ny', 'dx', '2026-09-02'), entry('nz', 'd2', '2026-09-01')],
  ),
  plans: {
    plans: [
      // On the device, with one routine more in the file.
      plan('p1', 'Plan A', [routine('r1', 'Routine A'), routine('r3', 'Routine B')]),
      plan('p2', 'Plan B', [routine('rx', 'Routine A'), routine('r4', 'Routine C')]),
    ],
    standaloneRoutines: [routine('ry', 'Routine E'), routine('r5', 'Routine F')],
  },
  workouts: { activeWorkout: null, completedWorkouts: [workout('w1', 'Push'), workout('w2', 'Pull')] },
  exercises: [exercise('e1', 'Sled'), exercise('e2', 'Yoke')],
});
const counts = (inspection: any, key: 'newRecords' | 'existingRecords') =>
  Object.fromEntries(Object.entries<any>(inspection.categories).map(([category, summary]) => [category, summary[key]]));

for (const file of ['backupRepository.ts', 'backupRepository.web.ts']) {
  const name = file.includes('web') ? 'browser' : 'native';

  for (const [kind, shared] of [
    ['workout', transfer({ workouts: { activeWorkout: null, completedWorkouts: [workout('w1', 'Push')] } }, { kind: 'workout', title: 'Push' })],
    ['routine', transfer({ plans: { plans: [], standaloneRoutines: [routine('r2', 'Routine E')] } }, { kind: 'routine', title: 'Routine E' })],
    ['plan', transfer({ plans: { plans: [plan('p1', 'Plan A', [{ ...routine('r1', 'Routine A'), planId: 'p1' }])], standaloneRoutines: [] } }, { kind: 'plan', title: 'Plan A' })],
    ['exercise', transfer({ exercises: [exercise('e1', 'Sled')] }, { kind: 'exercise', title: 'Sled' })],
  ] as const) {
    test(`${name}: a shared ${kind} that is on the device is not new`, async () => {
      const api = repository(file, device());
      const incoming = sharedImport.freshenSharedIds(normalization.normalizeDataTransfer(shared as any));
      const review = await api.inspectDataTransfer(incoming);
      expect(review.conflict).toBeUndefined();
      const added = (await api.mergeDataTransfer(incoming)).categories;
      expect(added).toEqual({ workouts: 0, plans: 0, exercises: 0, workoutTypes: 0, measurements: 0 });
      expect(counts(review, 'newRecords')).toEqual(added);
      expect(Object.values(counts(review, 'existingRecords')).reduce((sum: number, count: any) => sum + count, 0)).toBe(kind === 'plan' ? 2 : 1);
    });
  }

  for (const [title, make, expected] of [
    ['nothing new', sameRecords, { workouts: 0, plans: 0, exercises: 0, workoutTypes: 0, measurements: 0 }],
    // Plan B, Routines B, C, F and the copy of Routine A inside Plan B is left out.
    ['some new records', mixedRecords, { workouts: 1, plans: 4, exercises: 1, workoutTypes: 1, measurements: 3 }],
  ] as const) {
    test(`${name}: the review of a data dump with ${title} counts what the import adds`, async () => {
      const api = repository(file, device());
      const incoming = normalization.normalizeDataTransfer(make());
      const review = await api.inspectDataTransfer(incoming);
      const result = await api.mergeDataTransfer(incoming);
      expect(result.categories).toEqual(expected);
      expect(counts(review, 'newRecords')).toEqual(expected);
      expect(review.activeWorkout).toBe(result.activeWorkoutAdded);

      // The per-item screen: each item alone, and each category alone, adds what the review said.
      const items = transferItems(incoming);
      for (const key of Object.keys(items) as (keyof typeof items)[]) {
        for (const item of items[key]) {
          const only = emptyImportSelection();
          only[key].add(item.id);
          const { categories } = await api.mergeDataTransfer(filterTransferToSelection(incoming, only));
          expect(review.newByItem[key].get(item.id) ?? 0, `${key} ${item.label}`)
            .toBe(Object.values<number>(categories).reduce((sum, count) => sum + count, 0));
        }
      }
    });
  }

  test(`${name}: a finished copy of the live workout is counted as the import writes it`, async () => {
    const api = repository(file, device());
    const incoming = normalization.normalizeDataTransfer(
      transfer({ workouts: { activeWorkout: null, completedWorkouts: [workout('live', 'Now')] } }));
    const review = await api.inspectDataTransfer(incoming);
    const result = await api.mergeDataTransfer(incoming);
    expect(review.categories.workouts.newRecords).toBe(result.categories.workouts);
  });
}
