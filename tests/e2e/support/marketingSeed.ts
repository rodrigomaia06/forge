/**
 * Fictional training for marketing captures (`visual/capture-website.spec.ts`, `visual/capture-store.spec.ts`): ten
 * weeks of history, a plan, a measure and a live session, written to web storage before the app loads.
 */
import type { Page } from '@playwright/test';

const DAY = 24 * 60 * 60 * 1000;

type SetSeed = { weight?: number; reps?: number; distanceKm?: number; seconds?: number };
type ExerciseSeed = { exerciseId: string; name: string; trackingType: string; sets: SetSeed[] };

/** The names and notes a person would have typed, so each language can have its own. */
export interface MarketingText {
  push: string;
  pull: string;
  legs: string;
  run: string;
  mobility: string;
  plan: string;
  planDetail: string;
  note: string;
  bodyWeight: string;
}

export const ENGLISH: MarketingText = {
  push: 'Push',
  pull: 'Pull',
  legs: 'Legs',
  run: 'Easy run',
  mobility: 'Mobility',
  plan: 'Strength block',
  planDetail: 'Three days a week.',
  note: 'Bench moved well. Paused reps on the last set.',
  bodyWeight: 'Body weight',
};

function marketingData(NOW: Date, text: MarketingText) {
  let count = 0;
  const at = (daysAgo: number, hour: number, minute = 0): number => {
    const d = new Date(NOW.getTime() - daysAgo * DAY);
    d.setHours(hour, minute, 0, 0);
    return d.getTime();
  };

  const id = (prefix: string): string => `site-${prefix}-${++count}`;

  function sets(seed: SetSeed[], doneAt: number, completed = true) {
    return seed.map((s) => {
      const measurements = [
        ...(s.distanceKm !== undefined ? [{ id: id('m'), kind: 'distance', unit: 'km', value: s.distanceKm }] : []),
        ...(s.seconds !== undefined ? [{ id: id('m'), kind: 'duration', unit: 'sec', value: s.seconds }] : []),
      ];
      return {
        id: id('set'),
        weight: s.weight !== undefined ? String(s.weight) : '',
        reps: s.reps !== undefined ? String(s.reps) : '',
        completed,
        ...(completed ? { completedAt: doneAt } : {}),
        ...(measurements.length ? { measurements } : {}),
      };
    });
  }

  function workout(name: string, type: string, daysAgo: number, hour: number, minutes: number, exercises: ExerciseSeed[], note = '') {
    const startedAt = at(daysAgo, hour);
    return {
      id: id('workout'),
      name,
      type,
      startedAt,
      completedAt: startedAt + minutes * 60 * 1000,
      durationSeconds: minutes * 60,
      averageRestSeconds: 95,
      note,
      exercises: exercises.map((e) => ({
        id: id('exercise'),
        exerciseId: e.exerciseId,
        name: e.name,
        trackingType: e.trackingType,
        sets: sets(e.sets, startedAt + minutes * 30 * 1000),
      })),
    };
  }

  const lift = (exerciseId: string, name: string, weight: number, reps: number[]): ExerciseSeed => ({
    exerciseId,
    name,
    trackingType: 'weight-reps',
    sets: reps.map((r) => ({ weight, reps: r })),
  });

  function completedWorkouts() {
    const list = [];
    // Ten weeks, oldest first, progressing with the odd flat or lighter week. Week 0 is the current week.
    const STEPS = [0, 0.5, 0.5, 1.5, 2, 1.5, 2.5, 3.5, 3, 4.5];
    for (let week = 9; week >= 0; week -= 1) {
      const step = STEPS[9 - week];
      const monday = week * 7 + ((NOW.getDay() + 6) % 7); // days back to that week's Monday
      list.push(
        workout(text.push, 'Strength', monday, 7, 58, [
          lift('barbell-bench-press', 'Barbell Bench Press', 70 + step * 2.5, [8, 8, 7]),
          lift('incline-dumbbell-press', 'Incline Dumbbell Press', 24 + step, [10, 10, 9]),
          lift('barbell-overhead-press', 'Barbell Overhead Press', 42.5 + step * 1.25, [8, 7, 6]),
          lift('cable-triceps-pushdown', 'Cable Triceps Pushdown', 30 + step * 2.5, [12, 12]),
        ], week === 0 ? text.note : ''),
      );
      list.push(
        workout(text.pull, 'Strength', monday - 3, 18, 52, [
          lift('barbell-row', 'Barbell Row', 60 + step * 2.5, [8, 8, 8]),
          lift('lat-pulldown', 'Lat Pulldown', 55 + step * 2.5, [10, 10, 9]),
          { exerciseId: 'neutral-grip-pull-up', name: 'Neutral-Grip Pull-Up', trackingType: 'bodyweight-reps', sets: [{ reps: 8 + Math.floor(step / 2) }, { reps: 7 + Math.floor(step / 2) }] },
        ]),
        workout(text.legs, 'Strength', monday - 5, 10, 64, [
          lift('barbell-squat', 'Barbell Back Squat', 90 + step * 5, [6, 6, 5]),
          lift('romanian-deadlift', 'Barbell Romanian Deadlift', 80 + step * 2.5, [8, 8]),
          lift('barbell-hip-thrust', 'Barbell Hip Thrust', 100 + step * 5, [10, 10]),
        ]),
        workout(text.run, 'Cardio', monday - 1, 19, 34, [
          { exerciseId: 'running', name: 'Running', trackingType: 'distance-duration', sets: [{ distanceKm: 5 + step * 0.2, seconds: 1800 + step * 20 }] },
        ]),
        workout(text.mobility, 'Mobility', monday - 6, 9, 20, [
          { exerciseId: 'plank', name: 'Plank', trackingType: 'duration', sets: [{ seconds: 60 }, { seconds: 60 }] },
        ]),
      );
    }
    return list.filter((w) => w.startedAt < NOW.getTime());
  }

  const routine = (name: string, type: string, exercises: ExerciseSeed[], planId?: string) => ({
    id: id('routine'),
    name,
    type,
    ...(planId ? { planId } : {}),
    exercises: exercises.map((e) => ({ id: id('rx'), exerciseId: e.exerciseId, name: e.name, trackingType: e.trackingType, sets: sets(e.sets, 0, false) })),
    createdAt: at(50, 12),
    updatedAt: at(10, 12),
  });

  function plansState() {
    const planId = 'site-plan-ppl';
    return {
      plans: [
        {
          id: planId,
          name: text.plan,
          description: text.planDetail,
          routines: [
            routine(text.push, 'Strength', [lift('barbell-bench-press', 'Barbell Bench Press', 82.5, [8, 8, 8]), lift('incline-dumbbell-press', 'Incline Dumbbell Press', 30, [10, 10, 10]), lift('barbell-overhead-press', 'Barbell Overhead Press', 50, [8, 8, 8])], planId),
            routine(text.pull, 'Strength', [lift('barbell-row', 'Barbell Row', 72.5, [8, 8, 8]), lift('lat-pulldown', 'Lat Pulldown', 65, [10, 10, 10])], planId),
            routine(text.legs, 'Strength', [lift('barbell-squat', 'Barbell Back Squat', 115, [6, 6, 6]), lift('romanian-deadlift', 'Barbell Romanian Deadlift', 92.5, [8, 8])], planId),
          ],
          createdAt: at(50, 12),
          updatedAt: at(10, 12),
        },
      ],
      standaloneRoutines: [
        routine(text.run, 'Cardio', [{ exerciseId: 'running', name: 'Running', trackingType: 'distance-duration', sets: [{ distanceKm: 6, seconds: 2100 }] }]),
      ],
    };
  }

  function activeWorkout() {
    const startedAt = NOW.getTime() - 23 * 60 * 1000;
    // `previous` mirrors what the app derives from history when a session starts.
    const done = (weight: number, reps: number, previous: string) => ({ id: id('set'), weight: String(weight), reps: String(reps), previous, completed: true, completedAt: startedAt + 10 * 60 * 1000 });
    const todo = (weight: number, reps: number, previous: string) => ({ id: id('set'), weight: String(weight), reps: String(reps), previous, completed: false });
    return {
      id: 'site-active',
      name: text.pull,
      type: 'Strength',
      startedAt,
      completedAt: null,
      note: '',
      exercises: [
        { id: id('exercise'), exerciseId: 'barbell-row', name: 'Barbell Row', trackingType: 'weight-reps', sets: [done(72.5, 8, '70 × 8'), done(72.5, 8, '70 × 8'), todo(72.5, 8, '70 × 8')] },
        { id: id('exercise'), exerciseId: 'lat-pulldown', name: 'Lat Pulldown', trackingType: 'weight-reps', sets: [todo(65, 10, '62.5 × 10'), todo(65, 10, '62.5 × 10'), todo(65, 10, '62.5 × 9')] },
      ],
    };
  }

  function preferences(appearance: 'light' | 'dark') {
    const weights = [80.4, 80.1, 80.3, 79.8, 79.9, 79.5, 79.6, 79.2, 79.4, 79.0, 78.9, 78.7, 78.8, 78.5];
    return {
      appearance,
      dailyMeasurementDefinitions: [{ id: 'site-weight', name: text.bodyWeight, unit: 'kg', icon: 'weight', color: '#7C8CF8' }],
      dailyMeasurementEntries: weights.map((value, index) => {
        const d = new Date(NOW.getTime() - (weights.length - 1 - index) * 3 * DAY);
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return { id: `site-weight-${index}`, definitionId: 'site-weight', date, value };
      }),
    };
  }

  // A fresh install starts with every tile hidden; show a representative set.
  const dashboardLayout = [
    { id: 'start', kind: 'start', visible: true },
    { id: 'week', kind: 'week', visible: true },
    { id: 'last-workout', kind: 'last-workout', visible: true },
    { id: 'volume', kind: 'volume', visible: true },
    { id: 'muscle-heatmap', kind: 'muscle-heatmap', visible: true },
    { id: 'measurement:site-weight', kind: 'measurement', visible: true, settings: { measurementId: 'site-weight' } },
  ];

  return { completedWorkouts, plansState, activeWorkout, preferences, dashboardLayout };
}

interface SeedOptions {
  appearance: 'light' | 'dark';
  withActive: boolean;
  /** Dates are relative to this; the browser clock must tick, since a frozen one also freezes the app's animations. */
  now?: Date;
  text?: MarketingText;
  preferences?: Record<string, unknown>;
  layout?: unknown[];
  /** Other storage keys, such as a running rest timer. */
  extra?: Record<string, unknown>;
}

export async function seedMarketing(page: Page, options: SeedOptions): Promise<void> {
  const data = marketingData(options.now ?? new Date(), options.text ?? ENGLISH);
  await page.addInitScript(
    ([completed, plans, active, prefs, layout, extra]) => {
      localStorage.setItem('@forge/dashboard-layout-v1', JSON.stringify(layout));
      localStorage.setItem('@forge/completed-workouts', JSON.stringify(completed));
      localStorage.setItem('@forge/plans-v1', JSON.stringify(plans));
      localStorage.setItem('@forge/active-workout', JSON.stringify(active));
      localStorage.setItem('@forge/settings-preferences', JSON.stringify(prefs));
      for (const [key, value] of Object.entries(extra)) localStorage.setItem(key, JSON.stringify(value));
    },
    [
      data.completedWorkouts(),
      data.plansState(),
      options.withActive ? data.activeWorkout() : null,
      { ...data.preferences(options.appearance), ...options.preferences },
      options.layout ?? data.dashboardLayout,
      options.extra ?? {},
    ] as const,
  );
}

/**
 * Captures sit in an iPhone bezel, so the app must leave room for the camera cutout and home indicator like it does
 * on a device. The web safe-area provider measures a hidden element padded with `env(safe-area-inset-*)`, which is 0
 * in a browser; override that padding.
 */
export async function deviceInsets(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // Init scripts can run before <html> exists (WebKit); add the rule once it does.
    const add = () => {
      const style = document.createElement('style');
      style.textContent = `div[style*="safe-area-inset-top"] {
        padding-top: 62px !important;
        padding-bottom: 34px !important;
      }`;
      document.head.appendChild(style);
    };
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add, { once: true });
  });
}
