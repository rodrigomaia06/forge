import type { Translate } from '../../i18n/translate';
import type {
  IconName,
  Workout,
  WorkoutPlan,
  WorkoutRoutine,
  WorkoutTypePreference,
} from '../../types';

export const workoutTypeIconChoices = [
  { value: 'fitness-outline' },
  { value: 'weight' },
  { value: 'activity' },
  { value: 'running' },
  { value: 'cycling' },
  { value: 'swimming' },
  { value: 'walking' },
  { value: 'hiking' },
  { value: 'stretching' },
  { value: 'yoga' },
  { value: 'warm-up' },
  { value: 'martial-arts' },
  { value: 'jump-rope' },
  { value: 'tennis-ball' },
  { value: 'basketball' },
  { value: 'basketball-ball' },
  { value: 'volleyball' },
  { value: 'baseball' },
  { value: 'golf' },
  { value: 'table-tennis' },
  { value: 'skiing' },
  { value: 'skateboarding' },
  { value: 'task-list' },
  { value: 'heart' },
  { value: 'recovery' },
  { value: 'stopwatch' },
  { value: 'shoe' },
  { value: 'layers' },
] as const satisfies readonly { value: IconName }[];

/** Readable icon name in the interface language, for accessibility labels and the editor row. */
export function workoutTypeIconName(t: Translate, icon: string): string {
  const choice = workoutTypeIconChoices.find(({ value }) => value === icon);
  return choice ? t(`workoutTypeEditor.icon_${choice.value}`) : icon;
}

const defaultIcons: Record<string, IconName> = {
  strength: 'fitness-outline',
  calisthenics: 'activity',
  mobility: 'stretching',
  cardio: 'running',
  functional: 'task-list',
  'olympic-weightlifting': 'weight',
  plyometrics: 'activity',
  'court-sport': 'tennis-ball',
  'field-sport': 'basketball',
  'martial-arts': 'warm-up',
};

export function isWorkoutTypeIcon(value: unknown): value is IconName {
  return workoutTypeIconChoices.some((choice) => choice.value === value);
}

export function matchesWorkoutType(value: string, type: WorkoutTypePreference): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized === type.id.trim().toLowerCase() || normalized === type.name.trim().toLowerCase()
  );
}

export function defaultWorkoutTypeIcon(value: string): IconName {
  return defaultIcons[value.trim().toLowerCase().replace(/\s+/g, '-')] ?? 'fitness-outline';
}

export function workoutTypeIcon(type: WorkoutTypePreference): IconName {
  return isWorkoutTypeIcon(type.icon) ? type.icon : defaultWorkoutTypeIcon(type.id);
}

export function resolveWorkoutTypeIcon(
  value: string | undefined,
  types: readonly WorkoutTypePreference[],
): IconName {
  const preference = types.find((type) => matchesWorkoutType(value ?? '', type));
  return preference ? workoutTypeIcon(preference) : defaultWorkoutTypeIcon(value ?? '');
}

export function workoutTypeUsage(
  type: WorkoutTypePreference,
  workouts: readonly Workout[],
  plans: readonly WorkoutPlan[],
  standaloneRoutines: readonly WorkoutRoutine[],
) {
  return {
    workouts: workouts
      .filter((workout) => workout.completedAt !== null && matchesWorkoutType(workout.type, type))
      .sort(
        (left, right) =>
          (right.completedAt ?? right.startedAt) - (left.completedAt ?? left.startedAt),
      ),
    routines: [
      ...standaloneRoutines
        .filter((routine) => matchesWorkoutType(routine.type, type))
        .map((routine) => ({ routine, planName: undefined as string | undefined })),
      ...plans.flatMap((plan) =>
        plan.routines
          .filter((routine) => matchesWorkoutType(routine.type, type))
          .map((routine) => ({ routine, planName: plan.name })),
      ),
    ],
  };
}
