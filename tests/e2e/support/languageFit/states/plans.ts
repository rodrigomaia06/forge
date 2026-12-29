/**
 * The Plans area: the Plans tab (resting, edit mode, empty), its sheets and dialogs, and the routine editor in create,
 * view and edit modes with every tracking type. Also the small step helpers the settings and exercises files share.
 */
import type { Locator, Page } from '@playwright/test';

import { taxonomyText } from '../../../../../src/i18n/taxonomy';
import type { SetTarget, TrackingType, WorkoutExerciseInput, WorkoutRoutine } from '../../../../../src/types';
import { PLAN_DESCRIPTION, PLAN_NAMES, ROUTINE_NAMES, ROUTINE_NOTE, SEEDED_NAMES, type Seed } from '../seed';
import { failWrites, state, type Area, type FitApp, type OpenOptions } from '../state';

const SHORT_DESCRIPTION = 'Twice a week';
SEEDED_NAMES.push(SHORT_DESCRIPTION);

export const button = (page: Page | Locator, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

/** The dock tab of a root screen. */
export const openTab = (app: FitApp, tab: 'common.plans' | 'common.settings' | 'common.history') =>
  app.page.getByRole('tab', { name: app.t(tab), exact: true }).click();

/** Drag a swipeable row left far enough to reveal its action. */
export async function swipeLeft(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('No swipe target');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.75, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75 - 150, y, { steps: 10 });
  await page.mouse.up();
}

/**
 * A state shows one image at the top of its page, to keep the set a person must look at small. The states in `walk`
 * have text further down and keep the default: one image per scroll position.
 */
export function onePage(name: string, area: Area, walk: readonly string[], steps: (app: FitApp) => Promise<unknown>) {
  state(name, area, async (app) => {
    let captured = false;
    await steps({
      ...app,
      capture: async (options) => {
        captured = true;
        await app.capture(options);
      },
    });
    if (!captured) await app.capture({ scroll: walk.includes(name) ? 'all' : 'current' });
  });
}
/** One image of a long list of single words in a sheet, by making the window tall enough to hold it. */
export async function tall(app: FitApp, height: number) {
  const size = app.page.viewportSize();
  if (size) await app.page.setViewportSize({ width: size.width, height });
  await app.capture({ scroll: 'current' });
}

// --- Plans ---
const WALK = ['plans/routine-edit-expanded'];

/** The rich plans plus a description, one exercise, no exercises and a plan without routines. */
function richPlans(seed: Seed) {
  seed.plans[0].description = PLAN_DESCRIPTION;
  seed.plans[1].description = SHORT_DESCRIPTION;
  seed.plans[2].routines = [];
  seed.standaloneRoutines[1].exercises = seed.standaloneRoutines[1].exercises.slice(0, 1);
  seed.standaloneRoutines[2].exercises = [];
}

function plans(name: string, after: (app: FitApp) => Promise<unknown>, options: OpenOptions = {}) {
  onePage(`plans/${name}`, 'plans', WALK, async (app) => {
    await app.open({
      ...options,
      seed: (seed) => {
        if (options.data !== 'empty') richPlans(seed);
        options.seed?.(seed);
      },
    });
    await openTab(app, 'common.plans');
    await after(app);
  });
}

const ready = (app: FitApp) => app.page.getByTestId('plans-header-actions').waitFor();
const edit = async (app: FitApp) => button(app.page, app.t('plans.editPlans')).click();
const routineOptions = (app: FitApp, index = 0) =>
  button(app.page, app.t('plans.routineActions', { name: ROUTINE_NAMES[index] })).first().click();
const sheet = (app: FitApp, testID: string) => app.page.getByTestId(testID).waitFor();

plans('list', ready);
plans('empty', (app) => app.page.getByTestId('plans-empty').waitFor(), { data: 'empty' });
// One routine each, so the plan's "Add routine" button is on the first screen.
plans('edit-mode', async (app) => { await edit(app); await button(app.page, app.t('plans.doneEditingPlans')).waitFor(); }, {
  seed: (seed) => {
    seed.standaloneRoutines = seed.standaloneRoutines.slice(0, 1);
    seed.plans[0].routines = seed.plans[0].routines.slice(0, 1);
  },
});
plans('creation-menu', async (app) => {
  await button(app.page, app.t('plans.createMenu')).click();
  await sheet(app, 'plans-creation-popover');
});
plans('routine-options', async (app) => { await routineOptions(app); await sheet(app, 'plans-options-sheet'); });
plans('routine-options-edit', async (app) => {
  await edit(app);
  await routineOptions(app);
  await sheet(app, 'plans-options-sheet');
});
plans('routine-move-to', async (app) => {
  await edit(app);
  await routineOptions(app);
  await button(app.page, app.t('plans.moveToMore')).click();
  await button(app.page, app.t('plans.backToRoutineOptions')).waitFor();
});
plans('plan-options', async (app) => {
  await app.page.getByTestId('plan-options-plan-0').click();
  await sheet(app, 'plans-plan-options-sheet');
});

async function openPlanEdit(app: FitApp) {
  await app.page.getByTestId('plan-options-plan-0').click();
  await button(app.page, app.t('plans.editPlan')).click();
  await app.page.getByLabel(app.t('plans.planName'), { exact: true }).waitFor();
}
plans('plan-edit-blank', async (app) => {
  await openPlanEdit(app);
  await app.page.getByLabel(app.t('plans.planName'), { exact: true }).fill('');
  await app.page.getByLabel(app.t('plans.planDescription'), { exact: true }).fill('');
});
plans('plan-edit-discard', async (app) => {
  await openPlanEdit(app);
  await app.page.getByLabel(app.t('plans.planName'), { exact: true }).fill('Changed');
  await button(app.page, app.t('plans.closeEditPlan')).last().click();
  await app.page.getByText(app.t('common.discardChangesTitle'), { exact: true }).waitFor();
});

async function deleteFromOptions(app: FitApp) {
  await button(app.page, app.t('common.delete')).click();
}
plans('delete-routine-confirm', async (app) => {
  await edit(app);
  await routineOptions(app);
  await deleteFromOptions(app);
  await sheet(app, 'plans-delete-routine-confirm');
});
plans('delete-plan-confirm', async (app) => {
  await app.page.getByTestId('plan-options-plan-0').click();
  await deleteFromOptions(app);
  await sheet(app, 'plans-delete-plan-confirm');
});
plans('swipe-delete-plan', async (app) => {
  await edit(app);
  // Swipe the card's header, above its routine rows.
  await swipeLeft(app.page, app.page.getByTestId('plan-options-plan-0').locator('xpath=..'));
  await button(app.page, app.t('plans.deleteNamed', { name: PLAN_NAMES[0] })).waitFor();
  await app.capture({ scroll: 'current' });
});
plans('save-failed', async (app) => {
  await ready(app);
  await failWrites(app.page, '@forge/plans-v1');
  await button(app.page, app.t('plans.createMenu')).click();
  await button(app.page, app.t('plans.newWorkoutPlan')).click();
  await app.page.getByTestId('plans-save-error').waitFor();
});
plans('share-failed', async (app) => {
  await app.page.getByTestId('plan-options-plan-0').click();
  await button(app.page, app.t('common.share')).click();
  await app.page.getByTestId('share-failed-notice').waitFor();
});

// --- Routine editor ---
const TRACKING: [string, string, TrackingType, Record<string, string>?][] = [
  ['barbell-bench-press', 'Barbell Bench Press', 'weight-reps'],
  ['pull-up', 'Pull-Up', 'bodyweight-reps'],
  ['assisted-pull-up', 'Assisted Pull-Up', 'assisted-bodyweight'],
  ['weighted-back-extension', 'Weighted Back Extension', 'weighted-bodyweight'],
  ['plank', 'Plank', 'duration'],
  ['pallof-press-hold', 'Pallof Press Hold', 'duration-weight'],
  ['running', 'Running', 'distance-duration'],
  ['farmers-carry', "Farmer's Carry", 'weight-distance'],
  ['band-face-pull', 'Band Face Pull', 'reps-only'],
  ['weighted-dead-hang', 'Weighted Dead Hang', 'weighted-bodyweight-duration'],
  ['bulgarian-split-squat-barbell', 'Barbell Bulgarian Split Squat', 'weight-reps', { laterality: 'unilateral' }],
];

const interval = (kind: SetTarget['kind'], unit: SetTarget['unit'], minValue: number, maxValue: number): SetTarget =>
  ({ id: `t-${kind}`, kind, unit, minValue, maxValue });

function trackedExercise([id, name, trackingType, extra]: (typeof TRACKING)[number], index: number): WorkoutExerciseInput {
  const target = trackingType.includes('duration') && trackingType !== 'distance-duration'
    ? interval('duration', 'sec', 45, 90)
    : trackingType.includes('distance')
      ? interval('distance', 'km', 2.5, 10)
      : interval('reps', 'count', 8, 12);
  return {
    id: `x${index}`,
    exerciseId: id,
    name,
    exerciseSnapshot: { id, name, trackingType, primaryMuscle: 'Chest', ...extra },
    // Two exercises in one superset.
    supersetId: index < 2 ? 'superset' : undefined,
    note: index === 0 ? 'Pause one second on the chest, keep the elbows tucked and stop with two reps in reserve.' : undefined,
    sets: [0, 1, 2].map((set) => ({ id: `x${index}s${set}`, weight: '120', reps: '10', plannedTargets: [target] })),
  };
}

const ATTRIBUTES = { 'Warm-up protocol before the first heavy set': 'Ten minutes on the rower, then two ramp sets', Gym: 'Basement' };
/** The first standalone routine, with every tracking type, a note and attributes. */
function detailed(seed: Seed) {
  const routine: WorkoutRoutine = seed.standaloneRoutines[0];
  routine.exercises = TRACKING.map(trackedExercise);
  routine.note = ROUTINE_NOTE;
  routine.attributes = ATTRIBUTES;
  routine.attributeIcons = { Gym: 'home' };
}

function routine(name: string, open: 'create' | 'view' | 'edit', after: (app: FitApp) => Promise<unknown>, seed?: (seed: Seed) => void) {
  plans(`routine-${name}`, async (app) => {
    if (open === 'create') {
      await button(app.page, app.t('plans.createMenu')).click();
      await button(app.page, app.t('plans.newRoutine')).click();
      await app.page.getByLabel(app.t('plans.routineName'), { exact: true }).waitFor();
    } else {
      await routineOptions(app);
      await button(app.page, app.t(open === 'view' ? 'plans.visualize' : 'common.edit')).click();
      await app.page.getByTestId('plans-options-sheet').waitFor({ state: 'detached' });
      await button(app.page, app.t('plans.routineOptions')).waitFor();
    }
    await after(app);
  }, {
    seed: (data) => {
      detailed(data);
      seed?.(data);
    },
  });
}

const nothing = async () => {};
const routineEditorOptions = async (app: FitApp) => {
  await button(app.page, app.t('plans.routineOptions')).click();
  await sheet(app, 'routine-options-sheet');
};
const typeRow = (app: FitApp, type: string) => button(app.page, app.t('plans.workoutTypeValue', { type }));

routine('create', 'create', nothing);
routine('create-discard', 'create', async (app) => {
  await app.page.getByLabel(app.t('plans.routineName'), { exact: true }).pressSequentially('Deload');
  await button(app.page, app.t('plans.cancelEditingRoutine')).click();
  await sheet(app, 'routine-confirmation-sheet');
});
routine('type-picker', 'edit', async (app) => {
  await typeRow(app, taxonomyText(app.t, 'workoutTypes', 'Strength')).click();
  await sheet(app, 'routine-type-sheet-surface');
});
async function newAttribute(app: FitApp) {
  await button(app.page, app.t('plans.addAttribute')).click();
  await sheet(app, 'routine-attribute-sheet');
}
routine('attribute-new', 'create', newAttribute);
routine('attribute-edit', 'edit', async (app) => {
  await button(app.page, app.t('common.editNamedAttribute', { name: 'Gym' })).click();
  await sheet(app, 'routine-attribute-sheet');
});
routine('view', 'view', nothing);
routine('view-options', 'view', routineEditorOptions);
routine('edit-options', 'edit', routineEditorOptions);
routine('edit-options-in-plan', 'edit', routineEditorOptions, (seed) => {
  // The options button pressed first belongs to the first plan's routine of the same name.
  seed.standaloneRoutines = [];
});
routine('plan-choice', 'edit', async (app) => {
  await routineEditorOptions(app);
  await button(app.page, app.t('plans.moveToPlan')).click();
  await sheet(app, 'routine-plan-choice-sheet');
});
routine('save-choice', 'edit', async (app) => {
  await app.page.getByLabel(app.t('plans.routineNote'), { exact: true }).pressSequentially('!');
  await button(app.page, app.t('plans.saveRoutine')).click();
  await sheet(app, 'routine-save-choice-sheet');
});
/** Every button whose label is this message with some name in it: exercise names are translated by the app. */
export function anyNamed(app: FitApp, key: 'live.expandNamed' | 'exercises.openNamed' | 'live.moreOptions') {
  const [before, after] = app.t(key, { name: '\u0000' }).split('\u0000').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${before}.+${after}$`);
}
const expand = (app: FitApp, testID: 'routine-exercise' | 'history-exercise', index: number) =>
  button(app.page.getByTestId(`${testID}-x${index}`), anyNamed(app, 'live.expandNamed')).click();
/** One set each, and no note or attributes (`routine-attribute-edit` shows them), so the tables need few images. */
function compact(seed: Seed) {
  const routine = seed.standaloneRoutines[0];
  routine.note = undefined;
  routine.attributes = undefined;
  for (const exercise of routine.exercises) exercise.sets = exercise.sets?.slice(0, 1);
}
// "Not recorded" and the read-only columns; the other column headers are in `routine-edit-expanded`.
routine('view-expanded', 'view', async (app) => {
  await expand(app, 'history-exercise', 2);
  await app.page.getByTestId('history-exercise-x2').scrollIntoViewIfNeeded();
}, compact);
// The exercises with column headers of their own.
routine('edit-expanded', 'edit', async (app) => {
  for (const index of [0, 2, 3, 4, 6, 7]) await expand(app, 'routine-exercise', index);
}, compact);
routine('set-details', 'edit', async (app) => {
  await button(app.page.getByTestId('routine-exercise-x0'), anyNamed(app, 'live.expandNamed')).click();
  await button(app.page, app.t('live.openSetDetails', { set: 1 })).first().click();
  await sheet(app, 'set-details-sheet');
});
