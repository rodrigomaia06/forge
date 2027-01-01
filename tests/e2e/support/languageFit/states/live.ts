/**
 * The Live Workout area: the workout screen with every tracking type and row variant, its empty and failure
 * states, its dialogs, the exercise options sheet and its views, set details, the Add exercise picker, the rest
 * timer, the duration sheet and finishing. `history.ts` reuses the workout data and helpers exported here.
 */
import type { Locator, Page } from '@playwright/test';

import { exerciseCatalog, type ExerciseCatalogItem } from '../../../../../src/data/exerciseCatalog';
import { createExerciseSnapshot } from '../../../../../src/domain/exercises/exerciseSnapshot';
import { buildVariationFamily, hasComposableInputs } from '../../../../../src/domain/exercises/variationResolver';
import type { MessageKey } from '../../../../../src/i18n/messages';
import type { SetMeasurement, TrackingType, Workout, WorkoutExercise, WorkoutSet } from '../../../../../src/types';
import { daysAgo, LONG_WORKOUT, SEEDED_NAMES, TODAY, type Seed } from '../seed';
import { failWrites, state, type FitApp, type OpenOptions } from '../state';

// --- Data ---

export const NOTE =
  'Paused on the chest for two seconds, elbows tucked. Left shoulder felt tight on the last two sets, so stop before failure next time.';
export const ATTRIBUTES: Record<string, string> = {
  'Gym and platform number': 'Iron Temple, platform 3 next to the chalk bowl',
  Bodyweight: '104.6 kg',
  'Sleep quality last night': '',
};
export const ATTRIBUTE_ICONS = { 'Gym and platform number': 'location', Bodyweight: 'weight' } as const;
SEEDED_NAMES.push(...Object.keys(ATTRIBUTES), ...Object.values(ATTRIBUTES).filter(Boolean), NOTE);

const find = (test: (item: ExerciseCatalogItem) => boolean): ExerciseCatalogItem => {
  const item = exerciseCatalog.find(test);
  if (!item) throw new Error('No catalogue exercise for a language-fit state');
  return item;
};
const tracked = (mode: TrackingType, id?: string) =>
  find((item) => (id ? item.id === id : (item.trackingType ?? 'weight-reps') === mode && item.laterality !== 'unilateral'));

let ids = 0;
const measure = (kind: SetMeasurement['kind'], unit: SetMeasurement['unit'], value: number): SetMeasurement => ({
  id: `m${(ids += 1)}`,
  kind,
  unit,
  value,
});
export const set = (weight: string, reps: string, over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `ls${(ids += 1)}`,
  weight,
  reps,
  completed: false,
  ...over,
});

export function movement(item: ExerciseCatalogItem, sets: WorkoutSet[], over: Partial<WorkoutExercise> = {}): WorkoutExercise {
  return {
    id: `le${(ids += 1)}`,
    exerciseId: item.id,
    name: item.name,
    exerciseSnapshot: createExerciseSnapshot(item),
    sets,
    ...over,
  };
}

/** Big numbers, every set tag, the three badge dots, a note and previous values. */
export const bench = (over: Partial<WorkoutExercise> = {}) =>
  movement(
    tracked('weight-reps', 'barbell-bench-press'),
    [
      set('60', '12', { completed: true, tag: 'Warm Up', previous: '60 kg × 12' }),
      set('1234.5', '10', {
        completed: true,
        previousMeasurements: [measure('weight', 'kg', 1234.5), measure('reps', 'count', 100)],
        comment: NOTE,
        measurements: [measure('rpe', 'rpe', 7.5)],
        targets: [measure('weight', 'kg', 1237.5), measure('reps', 'count', 10)],
        targetWeight: '1237.5',
        targetReps: '10',
      }),
      set('1000', '8', { tag: 'Drop Set', previous: '1000 kg × 8' }),
      set('', '', { tag: 'Failure' }),
      set('', '', { tag: 'Back-Off' }),
    ],
    { note: NOTE, ...over },
  );

function everyTracking(): WorkoutExercise[] {
  const unilateral = find((item) => item.laterality === 'unilateral' && (item.trackingType ?? 'weight-reps') === 'weight-reps');
  const timed = (mode: TrackingType, over: Partial<WorkoutSet>[], id?: string) =>
    movement(
      tracked(mode, id),
      over.map((values) => set('', '', values)),
    );
  return [
    bench(),
    movement(unilateral, [
      set('42.5', '12', { completed: true, sideCompletion: { left: true, right: true }, previous: '40 kg × 12' }),
      set('42.5', '12', { sideCompletion: { left: true, right: false } }),
      set('42.5', '12'),
    ]),
    timed('duration', [
      { completed: true, previousMeasurements: [measure('duration', 'sec', 3725)], measurements: [measure('duration', 'sec', 3725)] },
      {},
    ]),
    timed('distance-duration', [
      {
        completed: true,
        previousMeasurements: [measure('distance', 'km', 42.195), measure('duration', 'sec', 12_600)],
        measurements: [measure('distance', 'km', 42.195), measure('duration', 'sec', 12_600)],
      },
      {},
    ]),
    timed('weight-distance', [
      {
        completed: true,
        previousMeasurements: [measure('weight', 'kg', 180), measure('distance', 'km', 0.04)],
        measurements: [measure('weight', 'kg', 180), measure('distance', 'km', 0.04)],
      },
      {},
    ]),
    timed('bodyweight-reps', [{ completed: true, measurements: [measure('reps', 'count', 25)], previous: '24' }, {}]),
    timed('weighted-bodyweight', [{ measurements: [measure('addedWeight', 'kg', 32.5), measure('reps', 'count', 8)] }, {}]),
    timed('assisted-bodyweight', [{ measurements: [measure('addedWeight', 'kg', 27.5), measure('reps', 'count', 8)] }, {}]),
    timed('duration-weight', [{ measurements: [measure('duration', 'sec', 90), measure('weight', 'kg', 52.5)] }]),
    movement(tracked('weight-reps', 'barbell-squat'), [set('220', '5')], { offSession: true }),
  ];
}

export function liveWorkout(exercises: WorkoutExercise[], over: Partial<Workout> = {}): Workout {
  return {
    id: 'live',
    name: LONG_WORKOUT,
    type: 'Strength',
    // 1 h 2 min before the run's "now" (14:00 local).
    startedAt: daysAgo(0, 13) - 2 * 60_000,
    completedAt: null,
    note: '',
    exercises,
    ...over,
  };
}

// --- Helpers ---

export const button = (app: FitApp, name: string | RegExp) =>
  app.page.getByRole('button', { name, exact: typeof name === 'string' });
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `t` for a key known only at run time, which the typed signature cannot check. */
const translate = (app: FitApp, key: MessageKey, params?: Record<string, string | number>) =>
  (app.t as (key: MessageKey, params?: Record<string, string | number>) => string)(key, params);

/** Match a message whose parameters (user or exercise names) may hold anything. */
export function pattern(app: FitApp, key: MessageKey, params: Record<string, string | number> = {}): RegExp {
  const wild = '\u0001';
  const names = Object.fromEntries(['name', 'group', 'title', 'summary', 'field', 'option'].map((item) => [item, wild]));
  const text = translate(app, key, { ...names, ...params });
  return new RegExp(`^${escape(text).replaceAll(wild, '.*')}$`);
}

/** Drag from a point near the middle of `target` to the left, to reveal a row's delete action. */
export async function swipeLeft(target: Locator, distance = 130): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const mouse = target.page().mouse;
  const x = box.x + Math.min(box.width - 10, Math.max(box.width / 2, distance + 10));
  const y = box.y + box.height / 2;
  await mouse.move(x, y);
  await mouse.down();
  await mouse.move(x - distance, y, { steps: 10 });
  await mouse.up();
  // The drag selects text and focuses what it started on.
  await target.page().evaluate(() => {
    window.getSelection()?.removeAllRanges();
    (document.activeElement as HTMLElement | null)?.blur();
  });
}

/**
 * Open a route the web app has no control for (missing records; sharing as an image is native only), through the
 * navigation prop of a mounted screen, as `share-image.spec.ts` does.
 */
export async function navigate(app: FitApp, name: string, params: Record<string, string> = {}) {
  await app.page.evaluate(
    ([route, args]) => {
      // Depends on React internals (`__reactFiber$` keys): web has no test-only route to these screens.
      const root = document.querySelector('#root') ?? document.body;
      const element = (root.firstElementChild ?? root) as unknown as Record<string, any>;
      const stack = [element[Object.keys(element).find((key) => key.startsWith('__reactFiber'))!]];
      while (stack.length) {
        const fiber = stack.pop();
        if (!fiber) continue;
        const nav = fiber.memoizedProps?.navigation;
        if (nav?.navigate && fiber.memoizedProps?.route) return nav.navigate(route, args);
        stack.push(fiber.sibling, fiber.child);
      }
      throw new Error('No screen with a navigation prop');
    },
    [name, params] as const,
  );
}

export interface LiveOptions extends OpenOptions {
  workout?: () => Workout;
  imperial?: boolean;
}

/** Open the app on a workout in progress (it starts on the Workout tab). */
export async function openLive(app: FitApp, { workout: make, imperial, seed: edit, ...options }: LiveOptions = {}) {
  await app.open({
    ...options,
    seed: (seed: Seed) => {
      seed.activeWorkout = make ? make() : liveWorkout([bench()]);
      if (imperial) seed.preferences.units = 'imperial';
      edit?.(seed);
    },
  });
  await app.page.getByTestId('live-workout-header').waitFor();
}

/** `scroll: 'current'` for sheets and dialogs, whose background list would not change. */
function live(name: string, options: LiveOptions, steps?: (app: FitApp) => Promise<unknown>) {
  state(`live/${name}`, 'live', async (app) => {
    await openLive(app, options);
    await steps?.(app);
  });
}

const dialog = (app: FitApp, testID: string) => app.page.getByTestId(testID).waitFor();

// --- The workout screen ---

const full = () => liveWorkout(everyTracking(), { attributes: { ...ATTRIBUTES }, attributeIcons: { ...ATTRIBUTE_ICONS } });
live('workout', { workout: full });
// Only the units differ from `workout`, so one viewport is enough.
live('workout-imperial', { workout: () => liveWorkout(everyTracking()), imperial: true }, (app) => app.capture({ scroll: 'current' }));
live('empty', { workout: () => liveWorkout([]) });
state('live/no-active-workout', 'live', async (app) => {
  await app.open();
  await navigate(app, 'MainTabs', { screen: 'ActiveWorkout' });
  await app.page.getByText(app.t('live.noActiveWorkout'), { exact: true }).waitFor();
});
live('swipe-exercise', {}, async (app) => {
  await swipeLeft(app.page.getByText(app.t('live.columnPrevious'), { exact: true }).first(), 100);
  await app.capture({ scroll: 'current' });
});
// --- Errors and dialogs of the screen ---

live('save-failed', {}, async (app) => {
  await failWrites(app.page, '@forge/active-workout');
  await app.page.getByTestId('set-row-4').getByRole('textbox').first().fill('42');
  await button(app, app.t('live.retrySaving')).waitFor();
  await app.capture({ scroll: 'current' });
});
const done = (exercises = 1, weight = '80') =>
  liveWorkout(
    Array.from({ length: exercises }, () => movement(tracked('weight-reps', 'barbell-bench-press'), [set(weight, '8', { completed: true })])),
    { routineId: 'solo-0' },
  );
live('finish-save-failed', { workout: () => done() }, async (app) => {
  await failWrites(app.page);
  await button(app, app.t('common.finishWorkout')).click();
  await app.page.getByText(app.t('live.saveFailed'), { exact: true }).waitFor();
  await app.capture({ scroll: 'current' });
});
live('discard-failed', {}, async (app) => {
  await failWrites(app.page, '@forge/active-workout');
  await button(app, app.t('live.cancelWorkout')).click();
  await app.page.getByTestId('discard-live-workout-confirmation').getByRole('button', { name: app.t('live.discardWorkout'), exact: true }).click();
  await app.page.getByText(app.t('live.discardFailed'), { exact: true }).waitFor();
  await app.capture({ scroll: 'current' });
});
live('dialog-discard', {}, async (app) => {
  await button(app, app.t('live.cancelWorkout')).click();
  await dialog(app, 'discard-live-workout-confirmation');
});
const implausible = (sets: WorkoutSet[]) => () => liveWorkout([movement(tracked('weight-reps', 'barbell-bench-press'), sets)]);
for (const [name, sets] of [
  ['sheet-unusual-value', [set('1234.5', '8', { completed: true })]],
  ['sheet-unusual-values', [set('1234.5', '500', { completed: true }), set('5000', '8', { completed: true })]],
] as const) {
  live(name, { workout: implausible([...sets]) }, async (app) => {
    await button(app, app.t('common.finishWorkout')).click();
    await dialog(app, 'finish-workout-sheet');
  });
}

// --- Exercise options ---

async function openOptions(app: FitApp, index = 0) {
  await button(app, pattern(app, 'live.moreOptions')).nth(index).click();
  await app.page.getByText(app.t('live.exerciseOptions'), { exact: true }).waitFor();
}
/** An action of the options sheet, which shows its title only on the action list. */
const option = (app: FitApp, key: MessageKey) => button(app, translate(app, key)).click();
function options(name: string, config: LiveOptions, after?: (app: FitApp) => Promise<unknown>, index = 0) {
  live(name, config, async (app) => {
    await openOptions(app, index);
    await after?.(app);
    await app.capture();
  });
}
options('options', {});
options('options-off-session', { workout: () => liveWorkout([bench({ offSession: true, note: '' })]) });
options('options-note', {}, async (app) => {
  await option(app, 'live.editNote');
  await app.page.getByRole('textbox', { name: app.t('live.exerciseNote'), exact: true }).waitFor();
});
options('options-note-empty', { workout: () => liveWorkout([bench({ note: '' })]) }, async (app) => {
  await option(app, 'live.addNote');
  await app.page.getByRole('textbox', { name: app.t('live.exerciseNote'), exact: true }).waitFor();
});
const warmup = async (app: FitApp) => {
  await option(app, 'live.warmupSets');
  await app.page.getByRole('textbox', { name: app.t('live.workingWeight'), exact: true }).waitFor();
};
options('options-warmup', {}, warmup);
options('options-warmup-empty', { workout: () => liveWorkout([movement(tracked('weight-reps', 'barbell-squat'), [set('', '')])]) , data: 'empty' }, warmup);
const tracking = async (app: FitApp) => {
  await option(app, 'live.tracking');
  await app.page.getByRole('radio').first().waitFor();
};
options('options-tracking', {}, tracking);
for (const [name, mode] of [
  ['options-tracking-bodyweight', 'bodyweight-reps'],
  ['options-tracking-assisted', 'assisted-bodyweight'],
  ['options-tracking-carry', 'weight-distance'],
  ['options-tracking-run', 'distance-duration'],
] as const) {
  options(name, { workout: () => liveWorkout([movement(tracked(mode), [set('', '')])]) }, tracking);
}
/** Pick another tracking mode on an exercise with recorded sets, which asks before discarding them. */
const discardTracking = async (app: FitApp) => {
  await tracking(app);
  await app.page.getByRole('radio').nth(1).click();
  await dialog(app, 'discard-tracking-confirmation');
};
options('dialog-discard-tracking', {}, discardTracking);
options('dialog-remove-exercise', {}, async (app) => {
  await button(app, pattern(app, 'live.removeNamed')).click();
  await app.page.getByText(app.t('live.removeExerciseTitle'), { exact: true }).waitFor();
});

// --- Set details ---

function setDetails(name: string, config: LiveOptions, index: number, after?: (app: FitApp) => Promise<unknown>) {
  live(name, config, async (app) => {
    await button(app, app.t('live.openSetDetails', { set: index })).first().click();
    await app.page.getByTestId('set-details-sheet').first().waitFor();
    await after?.(app);
    await app.capture();
  });
}
setDetails('set-details', {}, 2);
setDetails('set-details-untyped', {}, 4, (app) => app.page.getByTestId('set-next-session-section').waitFor());
setDetails('set-details-kind-picker', {}, 1, async (app) => {
  await button(app, app.t('live.changeSetKind')).click();
  await app.page.getByRole('radio').first().waitFor();
});
setDetails('set-details-run', { workout: () => liveWorkout([movement(tracked('distance-duration'), [set('', '')])]), imperial: true }, 1);
setDetails('set-details-assisted', { workout: () => liveWorkout([movement(tracked('assisted-bodyweight'), [set('', '')])]) }, 1);

// --- Add exercise picker ---

async function openPicker(app: FitApp) {
  await button(app, app.t('live.addExercise')).first().click();
  await app.page.getByTestId('add-exercise-catalogue').waitFor();
  await app.page.getByTestId('add-exercise-loading').waitFor({ state: 'detached' });
}
function picker(name: string, after?: (app: FitApp) => Promise<unknown>, config: LiveOptions = {}) {
  live(name, { workout: () => liveWorkout([]), ...config }, async (app) => {
    await openPicker(app);
    await after?.(app);
    // The catalogue is long and repeats one layout.
    await app.capture({ scroll: 'current' });
  });
}
const search = (app: FitApp, text: string) =>
  app.page.getByRole('textbox', { name: app.t('live.searchExercises'), exact: true }).fill(text);
/** The first catalogue group with the wanted shape, grouped as the picker does. */
function group(wanted: (variants: ExerciseCatalogItem[]) => boolean): string {
  const groups = new Map<string, ExerciseCatalogItem[]>();
  for (const item of exerciseCatalog) {
    const key = `${item.category} ${item.group}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const found = [...groups.values()].find((variants) => variants.length > 1 && wanted(variants));
  if (!found) throw new Error('No catalogue group for a language-fit state');
  return found[0].group;
}
const composable = () => group((variants) => hasComposableInputs(buildVariationFamily(variants)));
const equipment = () =>
  group(
    (variants) =>
      !hasComposableInputs(buildVariationFamily(variants)) &&
      variants.some((a) => variants.some((b) => a.id !== b.id && a.primaryEquipment === b.primaryEquipment)) &&
      new Set(variants.map((item) => item.primaryEquipment)).size > 1,
  );
/** A type the catalogue does not know, so no type filter hides a group. */
const anyType: LiveOptions = { workout: () => liveWorkout([], { type: 'Unlisted' }) };
async function expandGroup(app: FitApp, name: string) {
  await search(app, name);
  await app.page.getByTestId(`exercise-group-count-${name}`).click();
}
picker('picker');
picker('picker-no-type', undefined, { workout: () => liveWorkout([], { type: 'Physiotherapy rehabilitation' }) });
picker('picker-no-match', async (app) => search(app, 'zzzz'));
picker('picker-no-match-search', async (app) => search(app, 'zzzz'), { workout: () => liveWorkout([], { type: 'Unlisted' }) });
picker('picker-selected', async (app) => {
  const boxes = app.page.getByRole('checkbox');
  await boxes.nth(0).click();
  await boxes.nth(1).click();
});
picker('picker-equipment-group', async (app) => {
  await expandGroup(app, equipment());
  const nested = button(app, pattern(app, 'live.groupAndVariations', { count: 2 }));
  if (await nested.count() > 1) await nested.nth(1).click();
}, anyType);
picker('picker-facet-group', (app) => expandGroup(app, composable()), anyType);
picker('picker-output-chooser', async (app) => {
  await expandGroup(app, composable());
  // Two choices on one axis resolve to two exercises.
  const rows = app.page.getByTestId('add-exercise-catalogue').getByRole('checkbox');
  await rows.nth(0).click();
  await rows.nth(1).click();
  await button(app, app.t('live.confirmSelected')).click();
  await app.page.getByTestId('variation-output-chooser').waitFor();
}, anyType);

async function openFilters(app: FitApp) {
  await button(app, pattern(app, 'live.filtersActive', { count: 1 })).click();
  await app.page.getByTestId('catalog-filter-content').waitFor();
}
picker('picker-filters', openFilters);
for (const [name, key] of [
  ['types', 'live.filterWorkoutType'],
  ['equipment', 'live.filterEquipment'],
  ['category', 'live.filterCategory'],
] as const) {
  picker(`picker-filters-${name}`, async (app) => {
    await openFilters(app);
    await button(app, pattern(app, 'common.editFilter', { name: app.t(key) })).or(button(app, new RegExp(escape(app.t(key))))).first().click();
    await app.page.getByRole('checkbox').first().waitFor();
  });
}
state('live/dialog-replace', 'live', async (app) => {
  await openLive(app);
  await openOptions(app);
  await option(app, 'live.replaceExercise');
  await app.page.getByTestId('add-exercise-catalogue').waitFor();
  await app.page.getByTestId('add-exercise-loading').waitFor({ state: 'detached' });
  await app.page.getByTestId('add-exercise-catalogue').getByRole('checkbox').first().click();
  await app.capture({ suffix: 'picker', scroll: 'current' });
  await button(app, app.t('live.confirmSelected')).click();
  await app.page.getByText(app.t('live.replaceTitle'), { exact: true }).waitFor();
  await app.capture({ scroll: 'current' });
});

// --- Rest timer ---

/** A rest timer with `left` seconds of 2 minutes, restored from storage like after a restart. */
const resting = (left: number) => (seed: Seed) => {
  const now = Date.UTC(TODAY.year, TODAY.month, TODAY.day, 13);
  seed.extra = { '@forge/rest-timer-v1': { workoutId: 'live', endAt: now + left * 1000, duration: 120, lastActivityAt: now } };
};
const restSheet = async (app: FitApp) => {
  await app.page.getByTestId('workout-timer-strip').getByRole('button').nth(1).click();
  await app.page.getByTestId('rest-timer-sheet-surface').waitFor();
};
/** Wheels are scrollers, which a full capture would wind back to their first value. */
const asShown = (steps: (app: FitApp) => Promise<unknown>) => async (app: FitApp) => {
  await steps(app);
  await app.capture({ scroll: 'current' });
};
live('rest-picker', {}, asShown(restSheet));
// The clock runs while the sheet opens; these leave enough margin to stay in their phase.
for (const [name, left] of [['rest-running', 100], ['rest-overdue', -75]] as const) {
  live(name, { seed: resting(left) }, restSheet);
}
// --- Duration ---

const duration = async (app: FitApp) => {
  await button(app, app.t('live.openDuration')).click();
  await app.page.getByTestId('workout-duration-sheet-surface').waitFor();
};
live('duration', {}, duration);
live('dialog-reset-start-time', {}, async (app) => {
  await duration(app);
  await button(app, app.t('live.resetStartTime')).click();
  await dialog(app, 'reset-start-time-confirmation');
});
for (const [name, key, testID] of [
  ['duration-date', 'live.chooseStartDate', 'workout-duration-date-picker'],
  ['duration-time', 'live.chooseStartTime', 'workout-duration-time-picker'],
] as const) {
  live(name, {}, async (app) => {
    await duration(app);
    await button(app, app.t(key)).click();
    await app.page.getByTestId(testID).waitFor();
    await app.capture({ scroll: 'current' });
  });
}

// --- Finishing ---

const finish = (app: FitApp) => button(app, app.t('common.finishWorkout')).click();
const open = (count: number) => () =>
  liveWorkout(
    [movement(tracked('weight-reps', 'barbell-bench-press'), [set('80', '8', { completed: true }), ...Array.from({ length: count }, () => set('80', '8'))])],
    { routineId: 'solo-0' },
  );
for (const [name, count] of [['sheet-finish-incomplete-one', 1], ['sheet-finish-incomplete', 12]] as const) {
  live(name, { workout: open(count) }, async (app) => {
    await finish(app);
    await dialog(app, 'finish-workout-sheet');
  });
}
live('sheet-finish-incomplete-failed', { workout: open(12) }, async (app) => {
  await finish(app);
  await failWrites(app.page);
  await app.page.getByTestId('finish-workout-header').getByRole('button').last().click();
  await app.page.getByText(app.t('live.finishFailed'), { exact: true }).waitFor();
});

/** A workout whose structure differs from the routine it started from. */
const changed = (routineId: string | undefined, planId?: string) => () =>
  liveWorkout(
    [bench(), movement(tracked('weight-reps', 'barbell-squat'), [set('220', '5'), set('220', '5')])],
    {
      routineId,
      planId,
      routineStructureBaseline: routineId ? ({ routineName: 'Upper push', exercises: [], reusableExercises: [] } as Workout['routineStructureBaseline']) : undefined,
    },
  );
function finishSheet(name: string, config: LiveOptions, choice?: MessageKey, after?: (app: FitApp) => Promise<unknown>) {
  live(name, config, async (app) => {
    await finish(app);
    await app.page.getByTestId('finish-workout-sheet').waitFor();
    if (choice) await app.page.getByRole('radio', { name: new RegExp(`^${escape(translate(app, choice))}`) }).click();
    await after?.(app);
    await app.capture();
  });
}
const allDone = () => liveWorkout([movement(tracked('weight-reps', 'barbell-bench-press'), [set('80', '8', { completed: true })])]);
finishSheet('finish-blank', { workout: allDone });
finishSheet('finish-blank-new-routine', { workout: allDone }, 'live.saveAsRoutine');
finishSheet('finish-changed', { workout: changed('plan-0-r0', 'plan-0') });
finishSheet('finish-changed-new-routine', { workout: changed('plan-0-r0', 'plan-0') }, 'live.saveAsNewRoutine');
finishSheet('finish-routine-deleted', { workout: changed('gone') });
finishSheet('finish-failed', { workout: allDone }, 'live.historyOnly', async (app) => {
  await failWrites(app.page);
  await app.page.getByTestId('finish-workout-header').getByRole('button').last().click();
  await app.page.getByText(app.t('live.finishFailed'), { exact: true }).waitFor();
});

// Every combination of routine (unchanged, changed, none, deleted) and what there is to review.
const review = (unusual: boolean, missing: number, over: Partial<Workout>) => () =>
  liveWorkout(
    [
      movement(tracked('weight-reps', 'barbell-bench-press'), [
        set('80', '8', { completed: true }),
        set('80', '8', { completed: true }),
        set(unusual ? '800' : '80', '8', { completed: true }),
      ]),
      movement(tracked('weight-reps', 'barbell-squat'), [
        set('110', '5', { completed: true }),
        set('110', '5', { completed: missing < 2 }),
        set('110', '5', { completed: missing < 1 }),
      ]),
    ],
    { name: 'Upper push', ...over },
  );
const baseline = {
  routineStructureBaseline: { routineName: 'Upper push', exercises: [], reusableExercises: [] } as unknown as Workout['routineStructureBaseline'],
};
const unchanged = { routineId: 'solo-0' };
const edited = { routineId: 'plan-0-r0', planId: 'plan-0', ...baseline };
const deleted = { routineId: 'gone', ...baseline };
for (const [name, unusual, missing, over] of [
  ['same-missing', false, 2, unchanged],
  ['same-unusual', true, 0, unchanged],
  ['same-both', true, 2, unchanged],
  ['changed-done', false, 0, edited],
  ['changed-missing', false, 2, edited],
  ['changed-both', true, 2, edited],
  ['blank-done', false, 0, {}],
  ['blank-missing', false, 2, {}],
  ['deleted-missing', false, 2, deleted],
] as const) {
  finishSheet(`review-${name}`, { workout: review(unusual, missing, over) });
}
const oneSide = () =>
  liveWorkout(
    [
      movement(
        find((item) => item.laterality === 'unilateral' && item.trackingType === 'weight-reps'),
        [set('20', '8', { sideCompletion: { left: true, right: false } })],
      ),
    ],
    unchanged,
  );
finishSheet('review-one-side', { workout: oneSide });
