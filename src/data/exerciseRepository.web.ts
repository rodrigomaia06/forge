import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ExerciseCatalogItem } from './exerciseCatalog';
import { sanitizeCustomExercise } from './customExerciseSanitizer';
import { uniqueById } from './uniqueById';
import { queueWebWrite } from './webWriteQueue';

const KEY = '@forge/custom-exercises';
export async function loadCustomExercises(): Promise<ExerciseCatalogItem[]> {
  return queueWebWrite(async () => {
    try {
      const value = await AsyncStorage.getItem(KEY);
      const parsed = value ? (JSON.parse(value) as unknown) : [];
      return Array.isArray(parsed) ? parsed.flatMap((item) => sanitizeCustomExercise(item) ?? []) : [];
    } catch {
      return [];
    }
  });
}
export async function saveCustomExercises(exercises: ExerciseCatalogItem[]): Promise<void> {
  await queueWebWrite(() => AsyncStorage.setItem(KEY, JSON.stringify(uniqueById(exercises))));
}
