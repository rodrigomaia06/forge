import { expect, test, type Page } from '@playwright/test';

const KG_PER_LB = 0.45359237;

type Units = 'metric' | 'imperial';

async function seed(page: Page, units: Units, active: unknown, completed: unknown[] = []) {
  await page.addInitScript(
    ({ units, active, completed }) => {
      localStorage.setItem(
        '@forge/settings-preferences',
        JSON.stringify({ appearance: 'light', units }),
      );
      localStorage.setItem('@forge/active-workout', JSON.stringify(active));
      localStorage.setItem('@forge/completed-workouts', JSON.stringify(completed));
    },
    { units, active, completed },
  );
}

const carry = (sets: unknown[]) => ({
  id: 'carry-block',
  exerciseId: 'farmers-carry',
  name: "Farmer's Carry",
  trackingType: 'weight-distance',
  exerciseSnapshot: {
    id: 'farmers-carry',
    name: "Farmer's Carry",
    trackingType: 'weight-distance',
    primaryMuscle: 'forearms',
    equipment: ['dumbbell'],
  },
  sets,
});
const workout = (id: string, completedAt: number | null, exercises: unknown[]) => ({
  id,
  name: id,
  type: 'Strength',
  note: '',
  startedAt: Date.now() - 86400000 * 3,
  completedAt,
  exercises,
});
const recordedCarry = (id: string, id2: string) => ({
  id: id2,
  weight: '',
  reps: '',
  completed: true,
  measurements: [
    { id: `${id2}-w`, kind: 'weight', unit: 'kg', value: 32 },
    { id: `${id2}-d`, kind: 'distance', unit: 'km', value: 0.025 },
  ],
});

for (const units of ['metric', 'imperial'] as const) {
  const unit = units === 'metric' ? 'm' : 'yd';
  const entered = units === 'metric' ? '40' : '40';
  const storedKm = units === 'metric' ? 0.04 : 0.036576;

  test(`a farmer's carry is entered, listed and totalled in ${units === 'metric' ? 'metres' : 'yards'} (${units})`, async ({
    page,
  }, testInfo) => {
    const done = Date.now() - 86400000;
    await seed(
      page,
      units,
      workout('live', null, [carry([{ id: 'live-set', weight: '', reps: '', completed: false }])]),
      [
        workout('past', done, [
          carry([
            recordedCarry('a', 'past-1'),
            recordedCarry('a', 'past-2'),
            recordedCarry('a', 'past-3'),
          ]),
        ]),
      ],
    );
    await page.goto('/');
    await expect(page.getByLabel(`${unit} for set 1`)).toBeVisible();
    await page.getByLabel(`${unit} for set 1`).fill(entered);
    await expect(page.getByLabel(`${unit} for set 1`)).toHaveValue(entered);
    await page.getByLabel(/^(kg|lb) for set 1/).fill('20');
    await page.getByLabel(`${unit} for set 1`).blur();
    // Storage stays km.
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const active = JSON.parse(localStorage.getItem('@forge/active-workout') ?? 'null');
          return active?.exercises?.[0]?.sets?.[0]?.measurements?.find(
            (entry: { kind: string }) => entry.kind === 'distance',
          )?.value;
        }),
      )
      .toBeCloseTo(storedKm, 9);
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath(`carry-entry-${units}.png`) });

    await page.getByRole('button', { name: "More options for Farmer's Carry" }).click();
    await page.getByRole('button', { name: 'Exercise info', exact: true }).click();
    await page.getByRole('radio', { name: 'History', exact: true }).click();
    // Previous 25 m sets read in the user's short unit, never 0.025 km.
    await expect(page.getByLabel(unit, { exact: true }).first()).toBeVisible();
    await expect(
      page.getByText(units === 'metric' ? '0.025' : '0.016', { exact: false }),
    ).toHaveCount(0);
    await expect(
      page.getByText(units === 'metric' ? '25' : '27.3', { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath(`carry-history-${units}.png`) });

    await page.getByRole('radio', { name: 'Progress', exact: true }).click();
    await page.getByRole('button', { name: 'Progress metric', exact: true }).click();
    await page.getByRole('radio', { name: 'Total distance', exact: true }).click();
    await expect(page.getByTestId('exercise-progress-record')).toContainText(
      units === 'metric' ? '75 m' : '82 yd',
    );
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath(`carry-progress-${units}.png`) });
  });
}

test('warm-up sets and the plausibility warning use lb for imperial users', async ({
  page,
}, testInfo) => {
  const bench = (weight: string, completed: boolean) => ({
    id: 'bench-block',
    exerciseId: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    trackingType: 'weight-reps',
    exerciseSnapshot: {
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      trackingType: 'weight-reps',
      primaryMuscle: 'chest',
      equipment: ['barbell'],
    },
    sets: [
      {
        id: 'bench-set',
        weight,
        reps: '8',
        completed,
        measurements: [
          { id: 'bw', kind: 'weight', unit: 'kg', value: Number(weight) },
          { id: 'br', kind: 'reps', unit: 'count', value: 8 },
        ],
      },
    ],
  });
  await seed(page, 'imperial', workout('live', null, [bench(String(225 * KG_PER_LB), false)]));
  await page.goto('/');
  await page.getByRole('button', { name: 'More options for Barbell Bench Press' }).click();
  await page.getByRole('button', { name: 'Warm-up sets' }).click();
  await expect(page.getByLabel('Working weight')).toHaveValue('225');
  await page.waitForTimeout(350);
  await page.screenshot({ path: testInfo.outputPath('warmup-lb.png') });
  for (const lb of ['100', '145', '190'])
    await expect(page.getByText(`${lb} lb`, { exact: true })).toBeVisible();
  await expect(page.getByText(/\d+\.\d{2,} lb/)).toHaveCount(0);
});

test('the implausible-value warning is written in lb for imperial users', async ({
  page,
}, testInfo) => {
  await seed(
    page,
    'imperial',
    workout('live', null, [
      {
        id: 'bench-block',
        exerciseId: 'barbell-bench-press',
        name: 'Barbell Bench Press',
        trackingType: 'weight-reps',
        exerciseSnapshot: {
          id: 'barbell-bench-press',
          name: 'Barbell Bench Press',
          trackingType: 'weight-reps',
          primaryMuscle: 'chest',
          equipment: ['barbell'],
        },
        sets: [
          {
            id: 'bench-set',
            weight: '600',
            reps: '5',
            completed: true,
            measurements: [
              { id: 'bw', kind: 'weight', unit: 'kg', value: 600 },
              { id: 'br', kind: 'reps', unit: 'count', value: 5 },
            ],
          },
        ],
      },
    ]),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Finish workout' }).click();
  const dialog = page.getByTestId('finish-workout-sheet').getByTestId('unusual-values');
  await expect(dialog.getByLabel('lb for set 1')).toHaveValue('1322.8');
  await expect(dialog).not.toContainText('kg');
  await page.waitForTimeout(350);
  await page.screenshot({ path: testInfo.outputPath('plausibility-lb.png') });
});

test('imperial History rounds converted weights to one decimal and Progress plots in lb', async ({
  page,
}, testInfo) => {
  const day = 86400000;
  const squat = (suffix: string, kg: number) => ({
    id: `squat-${suffix}`,
    exerciseId: 'barbell-back-squat',
    name: 'Barbell Back Squat',
    trackingType: 'weight-reps',
    exerciseSnapshot: {
      id: 'barbell-back-squat',
      name: 'Barbell Back Squat',
      trackingType: 'weight-reps',
      primaryMuscle: 'quadriceps',
      equipment: ['barbell'],
    },
    sets: [
      {
        id: `set-${suffix}`,
        weight: String(kg),
        reps: '5',
        completed: true,
        measurements: [
          { id: `w-${suffix}`, kind: 'weight', unit: 'kg', value: kg },
          { id: `r-${suffix}`, kind: 'reps', unit: 'count', value: 5 },
        ],
      },
    ],
  });
  const at = (id: string, ago: number, kg: number) => ({
    ...workout(id, Date.now() - ago * day + 3600000, [squat(id, kg)]),
    startedAt: Date.now() - ago * day,
  });
  await seed(page, 'imperial', null, [at('a', 9, 28), at('b', 6, 30), at('c', 3, 32)]);
  await page.goto('/');
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByRole('button', { name: 'Open c' }).first().click();
  await page.getByRole('button', { name: 'Expand Barbell Back Squat' }).click();
  // 32 kg is 70.5479 lb: read-only History shows one decimal, never 70.548.
  await expect(page.getByText('70.5', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('70.548')).toHaveCount(0);
  await page.waitForTimeout(350);
  await page.screenshot({ path: testInfo.outputPath('history-lb.png') });

  await page.getByRole('button', { name: 'More options for Barbell Back Squat' }).click();
  await page.getByRole('button', { name: 'Exercise info', exact: true }).click();
  await page.getByRole('radio', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: 'Progress metric', exact: true }).click();
  await page.getByRole('radio', { name: 'Weight', exact: true }).click();
  // The opened workout (c) is excluded from its own history, so the latest point is b: 30 kg = 66.1 lb.
  await expect(page.getByTestId('exercise-progress-selection')).toContainText('66.1 lb');
  // The axis has no unit label, so its ticks must be lb too: 30 kg tops out near 66, never 30.
  // The chart draws a moment after the value above it.
  await expect
    .poll(() =>
      page
        .locator('svg text')
        .evaluateAll((nodes) =>
          Math.max(...nodes.map((node) => Number((node.textContent ?? '').replace(/,/g, ''))).filter(Number.isFinite)),
        ),
    )
    .toBeGreaterThan(60);
  await page.waitForTimeout(350);
  await page.screenshot({ path: testInfo.outputPath('progress-lb.png') });
});
