import { sessionChartLayout } from '../../src/components/charts/sessionChartLayout';
import {
  formatProgressValue,
  progressAxisScale,
} from '../../src/domain/exercises/progressPresentation';
import { test, expect } from '@playwright/test';
import {
  exerciseSessions,
  exerciseProgress,
  classifyProgress,
  metricsFor,
  metricLabel,
  defaultMetricFor,
  progressScope,
  progressInRange,
  validateProgressOverrides,
  mergeProgressOverrides,
} from '../../src/domain/exercises/progress';
import { trackingFields, measurementUnit } from '../../src/domain/exercises/tracking';
import { parseSettingsPreferences } from '../../src/data/settingsPreferences';
import type { TrackingType, Workout, WorkoutExercise, SetMeasurementKind } from '../../src/types';
const exercise = (mode: TrackingType = 'weight-reps'): WorkoutExercise => ({
  id: 'block',
  exerciseId: 'bench',
  name: 'Bench',
  trackingType: mode,
  sets: [{ id: 'set', weight: '50', reps: '8', completed: true }],
});
const workout = (blocks = [exercise()], id = 'w', date = 1): Workout => ({
  id,
  name: id,
  type: 'Strength',
  note: '',
  startedAt: date,
  completedAt: date + 100,
  exercises: blocks,
});
const fields: Record<SetMeasurementKind, number> = {
  weight: 50,
  addedWeight: 20,
  reps: 8,
  duration: 120,
  distance: 0.5,
  rpe: 8,
};
for (const mode of Object.keys(trackingFields) as TrackingType[]) {
  test(`calculates recorded metrics for ${mode}`, () => {
    const ex = exercise(mode);
    ex.sets[0].measurements = trackingFields[mode].map((kind) => ({
      id: kind,
      kind,
      unit: measurementUnit[kind],
      value: fields[kind],
    }));
    const sessions = exerciseSessions(ex, [workout([ex])]);
    const expected = {
      load: mode.startsWith('assisted') || mode.startsWith('weighted-bodyweight') ? 20 : 50,
      volume: mode === 'weighted-bodyweight' ? 160 : 400,
      'best-reps': 8,
      'total-reps': 8,
      'longest-duration': 120,
      'total-duration': 120,
      distance: 0.5,
      pace: 240,
    };
    for (const metric of metricsFor(mode))
      expect(exerciseProgress(ex, sessions, metric)[0].value).toBe(expected[metric]);
  });
}
test('keeps identities, modes and same-day sessions separate, combining repeated blocks', () => {
  const ex = exercise();
  const same = { ...exercise(), id: 'repeat' };
  const variation = { ...exercise(), exerciseId: 'incline' };
  const differentMode = exercise('duration-weight');
  const sessions = exerciseSessions(ex, [
    workout([ex, same, variation, differentMode]),
    workout([ex], 'second'),
    { ...workout(), id: 'active', completedAt: null },
  ]);
  expect(sessions).toHaveLength(2);
  expect(sessions.find((session) => session.workout.id === 'w')!.exercises).toHaveLength(2);
  expect(exerciseProgress(ex, sessions, 'volume').map((point) => point.value)).toEqual([400, 800]);
  expect(exerciseSessions({ ...ex, exerciseId: undefined }, [workout([ex])])).toHaveLength(1);
  expect(exerciseSessions(ex, [workout([{ ...ex, exerciseId: undefined }])])).toHaveLength(0);
  expect(
    exerciseSessions({ ...ex, exerciseId: undefined, name: ' bench ' }, [
      workout([{ ...ex, exerciseId: undefined }]),
    ]),
  ).toHaveLength(1);
});
test('history retains original sets while calculations omit warmups, incomplete, off-session and invalid data', () => {
  const ex = exercise();
  ex.sets.push(
    { ...ex.sets[0], id: 'warm', weight: '200', tag: 'Warm Up' },
    { ...ex.sets[0], id: 'unfinished', weight: '300', completed: false },
    { ...ex.sets[0], id: 'side', weight: '400', sideCompletion: { left: true, right: false } },
    { ...ex.sets[0], id: 'invalid', weight: 'NaN' },
    { ...ex.sets[0], id: 'invalid-reps', reps: '-2' },
  );
  const sessions = exerciseSessions(ex, [workout([ex, { ...ex, id: 'off', offSession: true }])]);
  expect(sessions[0].exercises[0].sets).toHaveLength(6);
  expect(exerciseProgress(ex, sessions, 'volume')[0].value).toBe(400);
  expect(exerciseProgress(ex, sessions, 'load')[0].value).toBe(50);
  expect(ex.sets[1].weight).toBe('200');
});
const points = (values: number[]) =>
  values.map((value, index) => ({ workoutId: `w${index}`, date: index * 86400000, value }));
test('filters clear spikes and drops independently and permits reversible overrides', () => {
  const source = points([100, 101, 100, 900, 100, 101, 100, 5, 100, 101, 100]);
  const filtered = classifyProgress(source);
  expect(filtered.filter((point) => point.excluded).map((point) => point.workoutId)).toEqual([
    'w3',
    'w7',
  ]);
  expect(classifyProgress(source, { w3: 'include', w0: 'exclude' })[3].excluded).toBe(false);
  expect(classifyProgress(source, { w3: 'include', w0: 'exclude' })[0].excluded).toBe(true);
  expect(classifyProgress(source)[3].excluded).toBe(true);
  expect(filtered[4].trend).toBe(100);
});
test('keeps sparse, zero baseline, ordinary fluctuation, gradual and sustained changes', () => {
  for (const values of [
    [100, 100, 1000],
    [0, 0, 0, 900, 0, 0, 0],
    [100, 120, 90, 115, 100, 125, 95],
    [10, 12, 14, 16, 18, 20, 22],
    [50, 50, 50, 50, 50, 100, 100, 100, 100, 100, 100],
  ])
    expect(classifyProgress(points(values)).some((point) => point.excluded)).toBe(false);
  expect(classifyProgress(points([1, 2]))[1].trend).toBeUndefined();
  expect(classifyProgress(points([1, 2, 3]))[2].trend).toBe(2);
  expect(classifyProgress(points([1, 2, 3, 4, 5, 6]))[5].trend).toBe(4);
});
test('range changes preserve full-history classifications and smoothed values', () => {
  const classified = classifyProgress(points([100, 100, 100, 1000, 100, 100, 100, 100]));
  const cropped = progressInRange(classified, 7, 9 * 86400000);
  expect(cropped.find((point) => point.workoutId === 'w3')).toEqual(classified[3]);
  expect(progressInRange(classified, 'all')).toEqual(classified);
});
test('override settings validate, round-trip backup JSON, merge without changing current choices and accept older backups', () => {
  const scope = progressScope(exercise(), 'load');
  const overrides = { [scope]: { w: 'exclude', other: 'include' } };
  const loaded = parseSettingsPreferences(JSON.stringify({ exerciseProgressOverrides: overrides }));
  expect(loaded.exerciseProgressOverrides).toEqual(overrides);
  expect(parseSettingsPreferences(JSON.stringify(loaded)).exerciseProgressOverrides).toEqual(
    overrides,
  );
  expect(parseSettingsPreferences('{}').exerciseProgressOverrides).toEqual({});
  expect(
    validateProgressOverrides({
      bad: { w: 'exclude' },
      [scope]: { w: 'delete', other: 'include' },
    }),
  ).toEqual({ [scope]: { other: 'include' } });
  expect(validateProgressOverrides([])).toEqual({});
  expect(mergeProgressOverrides({ [scope]: { w: 'include' } }, overrides, new Set(['w']))).toEqual({
    [scope]: { w: 'include' },
  });
});
test('pace aggregates distance and duration rather than averaging individual paces', () => {
  const ex = exercise('distance-duration');
  ex.sets = [1, 2].map((n) => ({
    id: String(n),
    weight: '',
    reps: '',
    completed: true,
    measurements: [
      { id: 'd', kind: 'distance', unit: 'km', value: n },
      { id: 't', kind: 'duration', unit: 'sec', value: 60 },
    ],
  }));
  expect(exerciseProgress(ex, exerciseSessions(ex, [workout([ex])]), 'pace')[0].value).toBe(40);
});

test('cardio metrics accept single-field sets and calculate pace only from measured pairs', () => {
  const ex = exercise('distance-duration');
  ex.sets = [
    { ...ex.sets[0], id: 'distance-only', measurements: [{ id: 'd', kind: 'distance', unit: 'km', value: 5 }] },
    { ...ex.sets[0], id: 'time-only', measurements: [{ id: 't', kind: 'duration', unit: 'sec', value: 120 }] },
    { ...ex.sets[0], id: 'pair', measurements: [
      { id: 'p-d', kind: 'distance', unit: 'km', value: 2 },
      { id: 'p-t', kind: 'duration', unit: 'sec', value: 60 },
    ] },
  ];
  const unpaired = workout([{ ...ex, sets: ex.sets.slice(0, 2) }], 'unpaired');
  const sessions = exerciseSessions(ex, [unpaired, workout([ex], 'paired')]);
  expect(exerciseProgress(ex, sessions, 'distance').map(({ value }) => value)).toEqual([7, 5]);
  expect(exerciseProgress(ex, sessions, 'total-duration').map(({ value }) => value)).toEqual([180, 120]);
  expect(exerciseProgress(ex, sessions, 'pace')).toMatchObject([{ workoutId: 'paired', value: 30 }]);
});

test('rejects invalid units, preserves supported fractional reps, and keeps empty histories usable', () => {
  const ex = exercise();
  ex.sets[0].measurements = [
    { id: 'weight', kind: 'weight', unit: 'count', value: 50 },
    { id: 'reps', kind: 'reps', unit: 'count', value: 8 },
  ];
  expect(exerciseProgress(ex, exerciseSessions(ex, [workout([ex])]), 'load')).toEqual([]);
  ex.sets[0].measurements[0].unit = 'kg';
  ex.sets[0].measurements[1].value = 1.5;
  expect(exerciseProgress(ex, exerciseSessions(ex, [workout([ex])]), 'best-reps')[0].value).toBe(
    1.5,
  );
  expect(exerciseProgress(ex, exerciseSessions(ex, [workout([ex])]), 'volume')[0].value).toBe(75);
  expect(exerciseSessions(ex, [])).toEqual([]);
});

test('load and volume classify anomalies independently without changing imported provenance', () => {
  const ex = exercise();
  const history = Array.from({ length: 9 }, (_, index) =>
    workout(
      [{ ...ex, sets: [{ ...ex.sets[0], reps: index === 4 ? '100' : '8' }] }],
      `w${index}`,
      index,
    ),
  );
  history[4].importSource = {
    source: 'hevy',
    sessionKey: 'source-session',
    fingerprint: 'content',
  };
  const sessions = exerciseSessions(ex, history);
  expect(exerciseProgress(ex, sessions, 'load').some((point) => point.excluded)).toBe(false);
  expect(exerciseProgress(ex, sessions, 'volume')[4].excluded).toBe(true);
  expect(history[4].exercises[0].sets[0].reps).toBe('100');
  expect(history[4].importSource).toEqual({
    source: 'hevy',
    sessionKey: 'source-session',
    fingerprint: 'content',
  });
});

test('formats canonical measurements using the current preferences, including inverse pace conversion', () => {
  expect(formatProgressValue('load', 100, 'imperial')).toBe('220.5\u00a0lb');
  expect(formatProgressValue('volume', 100, 'metric')).toBe('100\u00a0kg');
  expect(formatProgressValue('distance', 1.609344, 'imperial')).toBe('1\u00a0mi');
  expect(formatProgressValue('pace', 300, 'metric')).toBe('05:00/km');
  expect(formatProgressValue('pace', 300, 'imperial')).toBe('08:03/mi');
  expect(formatProgressValue('total-duration', 3661, 'imperial')).toBe('1:01:01');
});

test('calculates a large archive without collapsing sessions or mutating source sets', () => {
  const ex = exercise();
  const history = Array.from({ length: 5000 }, (_, index) =>
    workout([ex], `w${index}`, index * 86400000),
  );
  const sessions = exerciseSessions(ex, history);
  const result = exerciseProgress(ex, sessions, 'volume');
  expect(result).toHaveLength(5000);
  expect(result[result.length - 1].trend).toBe(400);
  expect(ex.sets[0].weight).toBe('50');
});

test('retains legacy weight and reps when a saved set only has an RPE measurement', () => {
  const ex = exercise();
  ex.sets[0].measurements = [{ id: 'rpe', kind: 'rpe', unit: 'rpe', value: 8 }];
  expect(exerciseProgress(ex, exerciseSessions(ex, [workout([ex])]), 'volume')[0].value).toBe(400);
});

test('positions chart points by actual session time and centres a constant series', () => {
  const layout = sessionChartLayout(
    [
      { date: 0, value: 50 },
      { date: 10, value: 50 },
      { date: 100, value: 50 },
    ],
    232,
    180,
  );
  expect(layout.x(0)).toBe(16);
  expect(layout.x(10)).toBe(36);
  expect(layout.x(100)).toBe(216);
  expect(layout.y(50)).toBe(90);
  expect(sessionChartLayout([{ date: 0, value: 50 }], 232, 180).x(0)).toBe(116);
});

test('short distance totals show in metres or yards, not fractions of a km', () => {
  // 3 x 25 m is 0.075 km stored.
  expect(formatProgressValue('distance', 0.075, 'metric', true)).toBe('75\u00a0m');
  expect(formatProgressValue('distance', 0.075, 'imperial', true)).toBe('82\u00a0yd');
  expect(formatProgressValue('distance', 0.3, 'metric')).toBe('0.3\u00a0km');
  expect(formatProgressValue('distance', 5, 'imperial')).toBe('3.11\u00a0mi');
});
test('weighted bodyweight has a Volume series from added weight times reps', () => {
  const ex = exercise('weighted-bodyweight');
  ex.sets = [
    { id: 'a', weight: '20', reps: '5', completed: true, measurements: [{ id: 'a1', kind: 'addedWeight', unit: 'kg', value: 20 }, { id: 'a2', kind: 'reps', unit: 'count', value: 5 }] },
    { id: 'b', weight: '10', reps: '10', completed: true, measurements: [{ id: 'b1', kind: 'addedWeight', unit: 'kg', value: 10 }, { id: 'b2', kind: 'reps', unit: 'count', value: 10 }] },
  ];
  expect(metricsFor('weighted-bodyweight')).toContain('volume');
  expect(metricsFor('assisted-bodyweight')).not.toContain('volume');
  expect(exerciseProgress(ex, exerciseSessions(ex, [workout([ex])]), 'volume')[0].value).toBe(200);
});

test('weighted bodyweight opens on Added weight and keeps Volume selectable; weight/reps opens on Volume', () => {
  expect(defaultMetricFor('weighted-bodyweight')).toBe('load');
  expect(metricsFor('weighted-bodyweight')).toContain('volume');
  expect(metricLabel('load', 'weighted-bodyweight')).toBe('Added weight');
  expect(defaultMetricFor('weight-reps')).toBe('volume');
  expect(defaultMetricFor('assisted-bodyweight')).toBe('load');
  expect(defaultMetricFor('distance-duration')).toBe('distance');
});
test('imperial chart axes plot in the unit the point labels show', () => {
  // Before this change the axis plotted raw kg / km for an imperial user (scale 1) while labels read lb / mi.
  expect(progressAxisScale('load', 'imperial')).toBeCloseTo(2.2046, 4);
  expect(progressAxisScale('volume', 'imperial')).toBeCloseTo(2.2046, 4);
  expect(progressAxisScale('distance', 'imperial')).toBeCloseTo(0.6214, 4);
  expect(progressAxisScale('distance', 'imperial', true)).toBeCloseTo(1093.6133, 3);
  expect(progressAxisScale('distance', 'metric', true)).toBe(1000);
  expect(progressAxisScale('pace', 'imperial')).toBeCloseTo(1.609344, 6);
  expect(progressAxisScale('load', 'metric')).toBe(1);
  expect(progressAxisScale('best-reps', 'imperial')).toBe(1);
  // A 32 kg point plots at 70.5 lb, so axis ticks and its label agree.
  const plotted = 32 * progressAxisScale('load', 'imperial');
  expect(
    formatProgressValue('load', plotted / progressAxisScale('load', 'imperial'), 'imperial'),
  ).toBe('70.5\u00a0lb');
  expect(Number(plotted.toFixed(1))).toBe(70.5);
});
