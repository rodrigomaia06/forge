/**
 * The data a language-fit state starts from, written to web storage before the app loads. `richSeed` is months of
 * history with big numbers and long names; `emptySeed` is a fresh install. A state edits the seed it asks for.
 * Names stay the same in every language, as a user's own names would, so rounds and languages compare.
 */
import type { DashboardTileConfig } from '../../../../src/state/dashboardLayout';
import type {
  DailyMeasurementDefinition,
  SettingsPreferences,
  Workout,
  WorkoutPlan,
  WorkoutRoutine,
} from '../../../../src/types';

/** The "now" every run starts at: a Wednesday in a month with a long name. Times are local (Europe/Lisbon). */
export const TODAY = { year: 2026, month: 8, day: 23 };
export const TIME_ZONE = 'Europe/Lisbon';

/** `days` before today in the data, at `hour` local time (the run sets TIME_ZONE for the browser only). */
export function daysAgo(days: number, hour = 7): number {
  // September is UTC+1 in Lisbon; an hour's drift in other months does not move a workout across a day.
  return Date.UTC(TODAY.year, TODAY.month, TODAY.day - days, hour - 1);
}

export interface Seed {
  workouts: Workout[];
  plans: WorkoutPlan[];
  standaloneRoutines: WorkoutRoutine[];
  preferences: Partial<SettingsPreferences>;
  /** Dashboard tiles in order; other kinds stay hidden. Absent: the app's default layout. */
  layout?: DashboardTileConfig[];
  activeWorkout: Workout | null;
  /** Other storage keys, such as a running rest timer. */
  extra?: Record<string, unknown>;
}

export const LONG_WORKOUT = 'Upper body hypertrophy: paused bench press, weighted pull-ups and accessories';
export const ROUTINE_NAMES = [
  'Posterior chain and grip strength with deficit Romanian deadlifts',
  'Upper push',
  'Full body conditioning for the second week of the deload',
  'Mobility',
];
export const PLAN_NAMES = ['Twelve-week powerbuilding periodisation', 'Summer maintenance', 'Return from injury block'];
export const PLAN_DESCRIPTION = 'Three heavy weeks, one deload, then retest every main lift before the next block.';
export const ROUTINE_NOTE = 'Start lighter than last time if the lower back still feels tight from the deadlifts.';
const CUSTOM_TYPES = ['Hybrid strongman conditioning', 'Physiotherapy rehabilitation'];

export const MEASUREMENTS: DailyMeasurementDefinition[] = [
  { id: 'm-weight', name: 'Bodyweight', unit: 'kg', icon: 'weight', color: '#7C8CF8' },
  { id: 'm-waist', name: 'Waist circumference at the navel, relaxed', unit: 'cm', icon: 'measure', color: '#F4A261' },
  { id: 'm-steps', name: 'Daily steps', unit: 'steps', icon: 'running', color: '#4CC3C0' },
  { id: 'm-heart', name: 'Resting heart rate on waking', unit: 'bpm', icon: 'heart', color: '#F27D7D' },
];

/** Every name and note a user typed in the data. The check treats text holding one of these as a name, not a label. */
export const SEEDED_NAMES: string[] = [
  LONG_WORKOUT,
  ...ROUTINE_NAMES,
  ...PLAN_NAMES,
  PLAN_DESCRIPTION,
  ROUTINE_NOTE,
  ...CUSTOM_TYPES,
  ...MEASUREMENTS.map((item) => item.name),
];

const EXERCISES: { id: string; name: string; primary: string; secondary: string[] }[] = [
  { id: 'barbell-bench-press', name: 'Barbell Bench Press', primary: 'Chest', secondary: ['Triceps', 'Front delts'] },
  { id: 'romanian-deadlift', name: 'Romanian Deadlift', primary: 'Hamstrings', secondary: ['Glutes', 'Lower back'] },
  { id: 'pull-up', name: 'Pull-Up', primary: 'Lats', secondary: ['Biceps', 'Forearms'] },
  { id: 'back-squat', name: 'Back Squat', primary: 'Quads', secondary: ['Glutes', 'Adductors'] },
  { id: 'overhead-press', name: 'Overhead Press', primary: 'Front delts', secondary: ['Side delts', 'Triceps'] },
  { id: 'cable-crunch', name: 'Cable Crunch', primary: 'Abs', secondary: ['Obliques'] },
];

function exercises(seed: number) {
  return [0, 1, 2, 3].map((offset) => {
    const exercise = EXERCISES[(seed + offset * (1 + (seed % 2))) % EXERCISES.length];
    return {
      id: `e${seed}-${offset}`,
      exerciseId: exercise.id,
      name: exercise.name,
      exerciseSnapshot: {
        id: exercise.id,
        name: exercise.name,
        trackingType: 'weight-reps' as const,
        primaryMuscle: exercise.primary,
        secondaryMuscles: exercise.secondary,
      },
      sets: Array.from({ length: 6 + (seed % 3) }, (_, set) => ({
        id: `s${seed}-${offset}-${set}`,
        weight: String(140 + ((seed + set) % 5) * 10),
        reps: String(8 + (set % 4)),
        completed: true,
      })),
    };
  });
}

export function workout(id: string, days: number, over: Partial<Workout> = {}, hour = 7): Workout {
  const startedAt = daysAgo(days, hour);
  const n = days + hour;
  const durationSeconds = 8_100 + (n % 4) * 900;
  return {
    id,
    name: n % 3 === 0 ? LONG_WORKOUT : ROUTINE_NAMES[n % ROUTINE_NAMES.length],
    type: ['Strength', 'Strength', 'Calisthenics', CUSTOM_TYPES[0], 'Mobility'][n % 5],
    startedAt,
    completedAt: startedAt + durationSeconds * 1000,
    durationSeconds,
    note: '',
    // Longer rests recently than before, so the rest tile shows a trend.
    averageRestSeconds: (days < 30 ? 185 : 95) + (n % 7) * 6,
    restTimerSamples: 24,
    exercises: exercises(n),
    ...over,
  };
}

/** Forty-five weeks, five sessions a week. Today is Wednesday: Monday has two, Tuesday one, today one. */
function history(): Workout[] {
  const result = [
    workout('mon-am', 2, { name: LONG_WORKOUT, type: 'Strength' }),
    workout('mon-pm', 2, { name: 'Mobility', type: 'Mobility' }, 18),
    workout('tue', 1, { type: CUSTOM_TYPES[0] }),
    workout('today', 0, { name: LONG_WORKOUT, type: 'Strength' }),
  ];
  for (let week = 0; week < 45; week += 1) {
    // Days counted back from last week's Sunday (three days before today).
    for (const [slot, offset] of [0, 1, 2, 4, 5].entries()) {
      result.push(workout(`w${week}-${slot}`, 3 + week * 7 + offset));
    }
  }
  return result;
}

function routine(id: string, name: string, type: string, planId?: string): WorkoutRoutine {
  return {
    id,
    name,
    type,
    planId,
    createdAt: daysAgo(200),
    updatedAt: daysAgo(100),
    exercises: exercises(id.length).map(({ sets, ...exercise }) => ({
      ...exercise,
      sets: sets.map(({ completed: _completed, ...set }) => set),
    })),
  };
}

export function plan(index: number, count: number): WorkoutPlan {
  return {
    id: `plan-${index}`,
    name: PLAN_NAMES[index],
    createdAt: daysAgo(200),
    updatedAt: daysAgo(100),
    routines: Array.from({ length: count }, (_, i) =>
      routine(`plan-${index}-r${i}`, ROUTINE_NAMES[(i + index) % ROUTINE_NAMES.length], i % 2 ? CUSTOM_TYPES[1] : 'Strength', `plan-${index}`),
    ),
  };
}

function measurementEntries() {
  return MEASUREMENTS.flatMap((definition, m) =>
    Array.from({ length: 120 }, (_, day) => {
      const date = new Date(Date.UTC(TODAY.year, TODAY.month, TODAY.day - day)).toISOString().slice(0, 10);
      const base = [104.6, 98.4, 23_450, 58][m];
      const step = [0.12, 0.09, -37, 0.05][m];
      return { id: `${definition.id}-${date}`, definitionId: definition.id, date, value: Math.round((base + day * step + (day % 3)) * 10) / 10 };
    }),
  );
}

const basePreferences = (): Partial<SettingsPreferences> => ({
  autoBackupEnabled: false,
  workoutTypes: CUSTOM_TYPES.map((name, i) => ({
    id: `custom-${i}`,
    name,
    color: ['#8E6FD8', '#3D9DB0'][i],
    source: 'custom',
  })),
});

export function richSeed(): Seed {
  return {
    workouts: history(),
    plans: [plan(0, 4), plan(1, 2), plan(2, 3)],
    standaloneRoutines: [0, 1, 2].map((i) => routine(`solo-${i}`, ROUTINE_NAMES[i], i === 2 ? CUSTOM_TYPES[0] : 'Strength')),
    preferences: {
      ...basePreferences(),
      dailyMeasurementDefinitions: MEASUREMENTS,
      dailyMeasurementEntries: measurementEntries(),
    },
    activeWorkout: null,
  };
}

export function emptySeed(): Seed {
  return { workouts: [], plans: [], standaloneRoutines: [], preferences: { autoBackupEnabled: false }, activeWorkout: null };
}
