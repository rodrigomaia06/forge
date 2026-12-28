import type { Language } from '../languages';
import { es } from './es';
import { it } from './it';
import { de } from './de';
import { fr } from './fr';
import { ptPT } from './pt-PT';
import { ru } from './ru';
import type { ExerciseTranslations } from './types';

/** English is the catalogue itself, so it has no entry. */
export const exerciseTranslations: Partial<Record<Language, ExerciseTranslations>> = { 'pt-PT': ptPT, es, fr, de, it, ru };
