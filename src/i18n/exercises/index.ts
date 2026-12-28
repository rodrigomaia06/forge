import type { Language } from '../languages';
import { ptPT } from './pt-PT';
import type { ExerciseTranslations } from './types';

/** English is the catalogue itself, so it has no entry. */
export const exerciseTranslations: Partial<Record<Language, ExerciseTranslations>> = { 'pt-PT': ptPT };
