/**
 * Interface-language name of a source field in a row problem. `CsvIssue.field` and the parsers keep the
 * English name, which parsing compares; only what a person reads goes through here.
 */
import { currentTranslate } from '../../i18n/translate';

const keys = {
  Record: 'fieldRecord',
  Date: 'fieldDate',
  Exercise: 'fieldExercise',
  Workout: 'fieldWorkout',
  Routine: 'fieldRoutine',
  Duration: 'fieldDuration',
  'End time': 'fieldEndTime',
  Weight: 'fieldWeight',
  Reps: 'fieldReps',
  Distance: 'fieldDistance',
  'Set duration': 'fieldSetDuration',
  RPE: 'fieldRpe',
  Order: 'fieldOrder',
  'Start date': 'fieldStartDate',
  'End date': 'fieldEndDate',
  'Exercise log ID': 'fieldExerciseLogId',
  'Superset partner': 'fieldSupersetPartner',
  'Exercise ID': 'fieldExerciseId',
  'Exercise name': 'fieldExerciseName',
  'Workout name': 'fieldWorkoutName',
  'Routine ID': 'fieldRoutineId',
  'Set type': 'fieldSetType',
  'Weight unit': 'fieldWeightUnit',
  'Distance unit': 'fieldDistanceUnit',
  'Minimum repetitions': 'fieldMinReps',
  'Maximum repetitions': 'fieldMaxReps',
} as const;

export function fieldLabel(field: string, t = currentTranslate()): string {
  return field in keys ? t(`dataTransfer.${keys[field as keyof typeof keys]}`) : field;
}
