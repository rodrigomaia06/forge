import { expect, test } from '@playwright/test';
import { exerciseCatalog } from '../../src/data/exerciseCatalog';
import { bundledExercises, CATALOG_VERSION } from '../../src/data/catalog/loadCatalog';
import { importExerciseMatcher } from '../../src/data/csvImport/exerciseMatching';
import { trackingFields } from '../../src/domain/exercises/tracking';
import { filterCatalog } from '../../src/domain/exercises/catalogSelectors';

const byId = new Map(bundledExercises.map((exercise) => [exercise.id, exercise]));
const match = importExerciseMatcher(exerciseCatalog);

// Audit 2026-12-24 A1-A41 (A6 is an alias on `pec-deck`, not a duplicate machine).
const added: Array<[string, string]> = [
  ['bayesian-cable-curl', 'weight-reps'],
  ['barbell-skull-crusher', 'weight-reps'],
  ['preacher-curl-barbell', 'weight-reps'],
  ['preacher-curl-dumbbell', 'weight-reps'],
  ['machine-dip', 'weight-reps'],
  ['z-press', 'weight-reps'],
  ['seal-row', 'weight-reps'],
  ['belt-squat', 'weight-reps'],
  ['larsen-press', 'weight-reps'],
  ['cossack-squat', 'weight-reps'],
  ['jefferson-curl', 'weight-reps'],
  ['glute-ham-raise', 'bodyweight-reps'],
  ['dumbbell-side-bend', 'weight-reps'],
  ['cable-side-bend', 'weight-reps'],
  ['dead-bug', 'reps-only'],
  ['bird-dog', 'reps-only'],
  ['hollow-body-hold', 'duration'],
  ['dragon-flag', 'bodyweight-reps'],
  ['v-up', 'bodyweight-reps'],
  ['bicycle-crunch', 'bodyweight-reps'],
  ['hanging-windshield-wiper', 'bodyweight-reps'],
  ['wall-sit', 'duration'],
  ['cable-pull-through', 'weight-reps'],
  ['donkey-calf-raise', 'weight-reps'],
  ['dumbbell-standing-calf-raise', 'weight-reps'],
  ['reverse-hack-squat', 'weight-reps'],
  ['barbell-walking-lunge', 'weight-reps'],
  ['barbell-step-up', 'weight-reps'],
  ['smith-machine-split-squat', 'weight-reps'],
  ['reverse-grip-lat-pulldown', 'weight-reps'],
  ['machine-pullover', 'weight-reps'],
  ['cable-upright-row', 'weight-reps'],
  ['barbell-reverse-curl', 'weight-reps'],
  ['zottman-curl', 'weight-reps'],
  ['drag-curl', 'weight-reps'],
  ['snatch-grip-deadlift', 'weight-reps'],
  ['turkish-get-up', 'weight-reps'],
  ['kettlebell-row', 'weight-reps'],
  ['hiking', 'distance-duration'],
  ['rope-climb', 'reps-only'],
];

test('catalogue v8 adds the reviewed exercises with their tracking types', () => {
  expect(CATALOG_VERSION).toBe(8);
  expect(added).toHaveLength(40);
  for (const [id, tracking] of added) expect(byId.get(id)?.trackingType, id).toBe(tracking);
  expect(byId.get('bayesian-cable-curl')).toMatchObject({
    familyId: 'curl',
    primaryEquipment: 'cable',
    primaryMuscle: 'biceps',
  });
  expect(filterCatalog(exerciseCatalog, { query: 'bayes' }).map((item) => item.id)).toContain(
    'bayesian-cable-curl',
  );
});

test('tracking fixes use fields the app knows, and every row has aliases', () => {
  for (const id of ['weighted-plank', 'weighted-dead-hang']) {
    expect(byId.get(id)?.trackingType, id).toBe('weighted-bodyweight-duration');
  }
  expect(trackingFields['weighted-bodyweight-duration']).toEqual(['addedWeight', 'duration']);
  for (const id of ['weighted-sit-up', 'weighted-back-extension'])
    expect(byId.get(id)?.trackingType, id).toBe('weighted-bodyweight');
  for (const id of ['neck-extension', 'neck-flexion', 'neck-lateral-flexion'])
    expect(byId.get(id)?.trackingType, id).toBe('weight-reps');
  expect(byId.get('hip-cars')?.trackingType).toBe('reps-only');
  // B7: the source row is a jumping split squat, so it stays an unloaded plyometric.
  expect(byId.get('kinetic-split-squats')).toMatchObject({
    trackingType: 'reps-only',
    category: 'plyometrics',
  });
  for (const exercise of bundledExercises)
    expect(Array.isArray(exercise.aliases), exercise.id).toBe(true);
  expect(
    bundledExercises.every(
      (exercise) => Object.hasOwn(exercise, 'aliases') || exercise.aliases.length === 0,
    ),
  ).toBe(true);
});

test('D7 corrects the primary muscle or class of four imported rows', () => {
  expect(byId.get('kinetic-intermediate-groin-stretch')?.primaryMuscle).toBe('adductors');
  expect(byId.get('kinetic-push-press-behind-the-neck')?.primaryMuscle).toBe('front-delts');
  expect(byId.get('kinetic-crossover-reverse-lunge')).toMatchObject({
    primaryMuscle: 'quads',
    category: 'quads',
    movementPattern: 'lunge',
  });
});

test('import names from Strong, Hevy and FitNotes resolve to the intended exercise', () => {
  for (const [name, id] of [
    ['Squat (Barbell)', 'barbell-squat'],
    ['Deadlift', 'barbell-deadlift'],
    ['Deadlift (Barbell)', 'barbell-deadlift'],
    ['Bench Press', 'barbell-bench-press'],
    ['Flat Barbell Bench Press', 'barbell-bench-press'],
    ['Lunge (Dumbbell)', 'forward-lunge-dumbbell'],
    ['Bulgarian Split Squat', 'bulgarian-split-squat-dumbbell'],
    ['Face Pull', 'cable-face-pull'],
    ['Dip', 'parallel-bar-dip'],
    ['Triceps Dip', 'parallel-bar-dip'],
    ['Chest Dip', 'parallel-bar-dip'],
    ['Bent Over Row (Barbell)', 'barbell-row'],
    ['Dumbbell Row', 'dumbbell-row'],
    ['Overhead Press (Dumbbell)', 'dumbbell-shoulder-press'],
    ['Rear Delt Reverse Fly (Dumbbell)', 'dumbbell-rear-delt-fly'],
    ['Rear Delt Reverse Fly (Machine)', 'reverse-pec-deck'],
    ['Iso-Lateral Row (Machine)', 'machine-row'],
    ['Treadmill', 'treadmill-running'],
    ["Farmer's Walk", 'farmers-carry'],
    ['Assault Bike', 'air-bike'],
    ['Incline Walk', 'incline-treadmill-walking'],
    ['Hyperextension', 'back-extension'],
    ['Muscle Up', 'bar-muscle-up'],
    ['Skullcrusher (Barbell)', 'barbell-skull-crusher'],
    ['Preacher Curl (Barbell)', 'preacher-curl-barbell'],
    ['Preacher Curl (Dumbbell)', 'preacher-curl-dumbbell'],
    ['Seated Dip (Machine)', 'machine-dip'],
    ['Chest Fly (Machine)', 'pec-deck'],
    ['Glute Ham Raise', 'glute-ham-raise'],
    ['Side Bend (Dumbbell)', 'dumbbell-side-bend'],
    ['Hiking', 'hiking'],
    ['Bayesian Cable Curl', 'bayesian-cable-curl'],
  ] as const)
    expect(match(name)?.id, name).toBe(id);
});

test('names that matched before the alias cleanup still map to the same exercise', () => {
  for (const [name, id] of [
    ['Bench Press (Dumbbell)', 'dumbbell-bench-press'],
    ['Squat (Smith Machine)', 'smith-machine-squat'],
    ['Sumo Deadlift', 'sumo-deadlift'],
    ['Lunge (Barbell)', 'barbell-reverse-lunge'],
    ['Reverse Lunge (Dumbbell)', 'reverse-lunge-dumbbell'],
    ['Overhead Press (Machine)', 'machine-shoulder-press'],
    ['Plank', 'plank'],
    ['Clean', 'clean'],
    ['Lat Pulldown (Cable)', 'lat-pulldown'],
    ['Incline Bench Press (Barbell)', 'incline-barbell-bench-press'],
    ['Pec Deck', 'pec-deck'],
    ['Pistol Squat', 'pistol-squat'],
  ] as const)
    expect(match(name)?.id, name).toBe(id);
  // Still genuinely ambiguous: stay unmatched rather than guess.
  expect(match('Curl')).toBeUndefined();
  expect(match('Triceps Extension (Cable)')).toBeUndefined();
});
