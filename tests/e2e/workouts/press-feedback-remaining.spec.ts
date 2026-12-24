import { expect, test, type Locator, type Page } from '@playwright/test';

// Press feedback on surfaces reached late in the October audit (issue 17): the exercise
// options sheet, Dashboard widget chooser, Logs, Backup & Export with its dialogs and
// transfer sheet, the import flows and the conditional confirmation dialogs. Every
// control is held in turn and its tint must fit the shape of its family. Manage backups
// is native-only (the Backups section is hidden on web and the route has no deep link).

test.use({ actionTimeout: 5000 });

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Held {
  name: string;
  box: Box;
  tint: Box | null;
  radius: number;
  clipped: boolean;
}

/** Hold a control, sample its press-state layer, then release without activating it. */
async function hold(page: Page, control: Locator, name: string): Promise<Held> {
  // Centre the control so the floating dock never covers the press point.
  await control.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(500);
  const box = (await control.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  const layer = control.getByTestId('forge-press-state-layer').first();
  const visible = await layer.isVisible();
  const tint = visible ? await layer.boundingBox() : null;
  const shape = visible
    ? await layer.evaluate((node) => {
        const radius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
        // A square tint is acceptable only when a fully rounded ancestor clips it (grouped rows).
        let clipped = false;
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          const corners = [
            style.borderTopLeftRadius,
            style.borderTopRightRadius,
            style.borderBottomLeftRadius,
            style.borderBottomRightRadius,
          ].map(parseFloat);
          if (style.overflow !== 'visible' && corners.every((corner) => corner > 0)) clipped = true;
        }
        return { radius, clipped };
      })
    : { radius: 0, clipped: false };
  await page.mouse.move(1, 1);
  // Release must not activate: the web build still delivers click to a captured pointer.
  await page.evaluate(() => {
    (window as unknown as { __noClick: boolean }).__noClick = true;
  });
  await page.mouse.up();
  await page.waitForTimeout(60);
  await page.evaluate(() => {
    (window as unknown as { __noClick: boolean }).__noClick = false;
  });
  return { name, box, tint, ...shape };
}

/** The tint family a held control must match, judged by its own size and radius. */
function expectShape(held: Held) {
  const { name, box, tint, radius, clipped } = held;
  expect(tint, `${name}: no press tint`).not.toBeNull();
  const t = tint!;
  // The tint never leaves its control.
  expect(t.x, name).toBeGreaterThanOrEqual(box.x - 0.5);
  expect(t.y, name).toBeGreaterThanOrEqual(box.y - 0.5);
  expect(t.x + t.width, name).toBeLessThanOrEqual(box.x + box.width + 0.5);
  expect(t.y + t.height, name).toBeLessThanOrEqual(box.y + box.height + 0.5);
  if (box.width <= 48 && box.height <= 48) {
    // Round icon controls: a centred circle (40 pt for the 44 pt target, the whole 32 pt info chip)
    // or an inset chip that keeps its larger target.
    expect(Math.abs(t.width - t.height), name).toBeLessThanOrEqual(1);
    expect(t.width, name).toBeLessThanOrEqual(Math.min(box.width, 40) + 0.5);
    expect(t.width, name).toBeGreaterThanOrEqual(16);
    // Checkbox chips (24 pt, radius 7) tint their own rounded square; the rest are circles.
    if (t.width > 24) expect(radius, name).toBeGreaterThanOrEqual(t.width / 2 - 0.5);
    else expect(radius, name).toBeGreaterThanOrEqual(5);
    expect(t.x + t.width / 2, name).toBeCloseTo(box.x + box.width / 2, 0);
  } else if (radius === 0) {
    // Full-bleed row: covers the whole row and sits inside a rounded clipping card.
    expect(t.width, name).toBeGreaterThanOrEqual(box.width - 1.5);
    expect(t.height, name).toBeGreaterThanOrEqual(box.height - 1.5);
    expect(clipped, `${name}: square tint is not clipped by a rounded card`).toBe(true);
  } else {
    // Painted or rounded control: rounded tint that settles inside (press scale, outline ring).
    expect(t.width, name).toBeGreaterThanOrEqual(box.width * 0.93);
    expect(t.height, name).toBeGreaterThanOrEqual(box.height * 0.85);
  }
}

/** Hold every visible, enabled control of a scope and check its tint. */
async function expectAll(
  page: Page,
  scope: Locator | Page,
  expected: string[],
  skip: RegExp = /^$/,
) {
  const sel = '[role="button"],[role="checkbox"],[role="radio"]';
  const labels = () =>
    scope.locator(sel).evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const rect = node.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.height < 400 &&
            node.getAttribute('aria-disabled') !== 'true'
          );
        })
        .map((node) => node.getAttribute('aria-label') ?? node.textContent ?? ''),
    );
  // Dialogs and sheets fade in; wait for their controls to exist and settle.
  await expect.poll(async () => (await labels()).length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  const names = await labels();
  const seen = new Set<string>();
  for (const label of names) {
    if (!label || skip.test(label) || seen.has(label)) continue;
    seen.add(label);
    const control = scope
      .locator(sel)
      .and(scope.getByLabel(label, { exact: true }))
      .first();
    if (!(await control.isVisible())) continue;
    expectShape(await hold(page, control, label));
  }
  for (const label of expected) expect([...seen], `${label} not held`).toContain(label);
}

const header =
  'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe';
const csvRow = (name: string) =>
  `${name},2026-09-20 08:00:00,2026-09-20 09:00:00,Session note,Mystery Lift,,Exercise note,0,normal,50,8,,,8`;
const sharedRoutine = (exercises: unknown[]) =>
  JSON.stringify({
    format: 'forge-data',
    version: 1,
    exportedAt: '2026-09-13T00:00:00.000Z',
    share: { kind: 'routine', title: 'Push Day', summary: '1 exercise' },
    selection: {
      workouts: false,
      plans: true,
      exercises: false,
      workoutTypes: false,
      measurements: false,
    },
    settings: { workoutTypes: [], dailyMeasurementDefinitions: [], dailyMeasurementEntries: [] },
    plans: {
      plans: [],
      standaloneRoutines: [
        { name: 'Push Day', type: 'Strength', exercises, createdAt: 0, updatedAt: 0 },
      ],
    },
    workouts: { activeWorkout: null, completedWorkouts: [] },
    customExercises: [],
  });
const fullTransfer = JSON.stringify({
  format: 'forge-data',
  version: 1,
  exportedAt: '2026-09-14T00:00:00.000Z',
  settings: { workoutTypes: [], dailyMeasurementDefinitions: [], dailyMeasurementEntries: [] },
  plans: {
    plans: [
      {
        id: 'imp-plan',
        name: 'Imported plan',
        createdAt: 1,
        updatedAt: 1,
        routines: [
          {
            id: 'imp-r',
            name: 'Imported routine',
            type: 'Strength',
            exercises: [],
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
    ],
    standaloneRoutines: [],
  },
  workouts: { activeWorkout: null, completedWorkouts: [] },
  customExercises: [],
});

async function pickFile(
  page: Page,
  button: string,
  file: { name: string; mimeType: string; text: string },
) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button, exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: file.name, mimeType: file.mimeType, buffer: Buffer.from(file.text) });
}

for (const appearance of ['light', 'dark'] as const) {
  test.describe(appearance, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(
        ({ appearance }) => {
          window.addEventListener(
            'click',
            (event) => {
              if ((window as unknown as { __noClick?: boolean }).__noClick)
                event.stopImmediatePropagation();
            },
            true,
          );
          localStorage.setItem(
            '@forge/settings-preferences',
            JSON.stringify({ appearance, logsEnabled: true }),
          );
          localStorage.setItem(
            '@forge/custom-exercises',
            JSON.stringify([
              {
                id: 'probe-curl',
                name: 'Probe curl',
                group: 'Probe family',
                category: 'Biceps',
                equipment: 'Dumbbell',
                primaryEquipment: 'Dumbbell',
                trackingType: 'weight-reps',
                workoutTypeIds: ['strength'],
                aliases: [],
                primaryMuscle: 'Biceps',
                secondaryMuscles: [],
                laterality: 'bilateral',
              },
            ]),
          );
          localStorage.setItem(
            '@forge/dashboard-layout-v1',
            JSON.stringify([{ id: 'streak', kind: 'streak', visible: true }]),
          );
          localStorage.setItem(
            '@forge/plans-v1',
            JSON.stringify({
              standaloneRoutines: [
                {
                  id: 'r1',
                  name: 'Probe routine',
                  type: 'Strength',
                  createdAt: 1,
                  updatedAt: 1,
                  exercises: [],
                },
              ],
              plans: [{ id: 'p1', name: 'Probe plan', routines: [], createdAt: 1, updatedAt: 1 }],
            }),
          );
          localStorage.setItem(
            '@forge/diagnostics-v1',
            JSON.stringify([
              { id: 'd1', at: Date.now() - 60000, kind: 'app-opened' },
              { id: 'd2', at: Date.now() - 30000, kind: 'data-exported' },
            ]),
          );
        },
        { appearance },
      );
      await page.goto('/');
    });

    test(`${appearance} Dashboard widget chooser rows and Add widgets button`, async ({ page }) => {
      await page.getByRole('button', { name: 'Edit dashboard', exact: true }).click();
      await expectAll(page, page.getByTestId('dashboard-hidden-tiles'), [
        'Show This week tile',
        'Show Muscle heatmap tile',
        'Add Note tile',
      ]);
      await page.addInitScript(() =>
        localStorage.setItem(
          '@forge/dashboard-layout-v1',
          JSON.stringify(
            [
              'start',
              'week',
              'training-time',
              'last-workout',
              'volume',
              'rest-stats',
              'muscle-balance',
              'consistency',
              'streak',
              'muscle-heatmap',
            ].map((kind) => ({ id: kind, kind, visible: false })),
          ),
        ),
      );
      await page.goto('/');
      await expect(page.getByTestId('dashboard-empty')).toBeVisible();
      await expectAll(page, page.getByTestId('dashboard-empty'), ['Add widgets']);
    });

    test(`${appearance} exercise options sheet and delete dialog`, async ({ page }) => {
      await page.getByRole('tab', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Exercises', exact: true }).click();
      await page.getByRole('button', { name: /^All exercises,/ }).click();
      await page.getByLabel('Search exercises', { exact: true }).fill('Probe');
      await page.getByRole('button', { name: 'Open Probe family', exact: true }).click();
      await page.getByRole('button', { name: 'Exercise options', exact: true }).click();
      await page.waitForTimeout(600);
      await expectAll(
        page,
        page,
        ['Close Exercise options', 'Edit exercise', 'Share exercise', 'Delete exercise'],
        /^(Back|Exercise options$|Change|Info$|Progress$|History$)/,
      );
      await page.getByRole('button', { name: 'Delete exercise', exact: true }).first().click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expectAll(page, page.getByRole('alert'), ['Cancel', 'Delete exercise']);
    });

    test(`${appearance} Logs rows, actions and filter sheet`, async ({ page }) => {
      await page.getByRole('tab', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Logs', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeVisible();
      await expectAll(page, page, ['Show', 'Copy all logs', 'Export logs', 'Clear logs'], /^Back/);
      await page.getByRole('button', { name: 'Show', exact: true }).click();
      await page.waitForTimeout(600);
      await expectAll(page, page.getByTestId('logs-filter-sheet'), ['Close Show']);
    });

    test(`${appearance} Backup & Export rows, export sheet and delete-all dialog`, async ({
      page,
    }) => {
      await page.getByRole('tab', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Backup & Export', exact: true }).click();
      await expectAll(
        page,
        page,
        ['Export data', 'Import data', 'Import from another app', 'Delete all app data'],
        /^Back/,
      );
      await page.getByRole('button', { name: 'Export data', exact: true }).click();
      await page.waitForTimeout(600);
      await expectAll(page, page.getByRole('dialog'), [
        'Close Export data',
        'Export selected data',
      ]);
      await page.getByRole('button', { name: 'Close Export data', exact: true }).last().click();
      await page.waitForTimeout(600);
      await page.getByRole('button', { name: 'Delete all app data', exact: true }).click();
      await expectAll(page, page.getByRole('alert'), ['Keep data', 'Delete all data']);
    });

    test(`${appearance} CSV import chooser, review and result screens`, async ({ page }) => {
      await page.getByRole('tab', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Backup & Export', exact: true }).click();
      await page.getByRole('button', { name: 'Import from another app', exact: true }).click();
      await expectAll(page, page, ['Hevy', 'Strong', 'FitNotes Android', 'FitNotes iOS'], /^Back/);
      await pickFile(page, 'Hevy', {
        name: 'w.csv',
        mimeType: 'text/csv',
        text: `${header}\n${csvRow('CSV morning')}`,
      });
      await expect(page.getByText('Hevy CSV detected', { exact: true })).toBeVisible();
      await expectAll(page, page, ['Continue CSV import'], /^(Back|Cancel)/);
      await page.getByRole('button', { name: 'Continue CSV import', exact: true }).click();
      await expectAll(page, page, ['Mystery Lift'], /^(Back|Cancel)/);
      await page.getByRole('button', { name: 'Mystery Lift', exact: true }).click();
      await page.waitForTimeout(600);
      await expectAll(
        page,
        page,
        ['Choose from library', 'Keep “Mystery Lift” as custom'],
        /^(Back|Cancel|Mystery Lift$)/,
      );
      await page
        .getByRole('button', { name: 'Keep “Mystery Lift” as custom', exact: true })
        .click();
      await page.getByRole('button', { name: 'Continue CSV import', exact: true }).click();
      await expectAll(page, page, ['Deselect all workouts', 'Review 1 workout'], /^(Back|Cancel)/);
      await page.getByRole('button', { name: 'Review 1 workout', exact: true }).click();
      await expectAll(page, page.getByTestId('csv-import-confirmation'), ['Import workouts']);
      await page.getByRole('button', { name: 'Import workouts', exact: true }).click();
      await expect(page.getByText('Import complete', { exact: true })).toBeVisible();
      await expectAll(page, page, ['Done', 'Cancel CSV import']);
    });

    test(`${appearance} data import selection, shared review and conflict screens`, async ({
      page,
    }) => {
      await page.getByRole('tab', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Backup & Export', exact: true }).click();
      await pickFile(page, 'Import data', {
        name: 'full.forge',
        mimeType: 'application/json',
        text: fullTransfer,
      });
      await expect(page.getByTestId('settings-detail-title').last()).toHaveText('Import');
      await expectAll(
        page,
        page,
        ['Deselect all Plans', 'Plans, 1 of 1 selected', 'Import 1 item'],
        /^Back/,
      );
      await page.getByRole('button', { name: /Import \d+ item/ }).click();
      await page.waitForTimeout(600);
      await expectAll(page, page.getByTestId('import-selection-summary'), ['Done']);
      await page
        .getByTestId('import-selection-summary')
        .getByRole('button', { name: 'Done' })
        .click();
      await page.getByRole('button', { name: 'Back to Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Backup & Export', exact: true }).click();
      await pickFile(page, 'Import data', {
        name: 'push.forge',
        mimeType: 'application/json',
        text: sharedRoutine([]),
      });
      await page.waitForTimeout(600);
      await expectAll(page, page.getByRole('dialog'), ['Import selected data']);
      await page.getByRole('button', { name: 'Import selected data', exact: true }).click();
      await expectAll(page, page.getByTestId('data-merged-summary'), ['Done']);
      await page.getByTestId('data-merged-summary').getByRole('button', { name: 'Done' }).click();
      await page.waitForTimeout(600);
      await pickFile(page, 'Import data', {
        name: 'push2.forge',
        mimeType: 'application/json',
        text: sharedRoutine([{ id: 'e1', name: 'Bench Press', sets: [] }]),
      });
      await expect(page.getByTestId('settings-detail-title').last()).toHaveText('Review update');
      await expectAll(page, page, ['Keep both', 'Skip', 'Update'], /^Back/);
    });

    test(`${appearance} routine delete and discard dialogs`, async ({ page }) => {
      await page.getByRole('tab', { name: 'Plans', exact: true }).click();
      await page
        .getByRole('button', { name: 'Routine actions for Probe routine', exact: true })
        .click();
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByRole('button', { name: 'Routine options', exact: true }).click();
      await page.getByRole('button', { name: 'Delete routine', exact: true }).first().click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expectAll(page, page.getByRole('alert'), ['Keep editing', 'Delete routine']);
      await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await page.getByRole('button', { name: 'Cancel editing routine', exact: true }).click();
      await page
        .getByRole('button', { name: 'Create workout, routine, or plan', exact: true })
        .click();
      await page
        .getByTestId('plans-creation-popover')
        .getByRole('button', { name: 'New routine', exact: true })
        .click();
      await page.getByLabel('Routine name', { exact: true }).fill('Draft routine');
      await page.getByRole('button', { name: 'Cancel editing routine', exact: true }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expectAll(page, page.getByRole('alert'), ['Keep editing', 'Discard changes']);
    });
  });
}
