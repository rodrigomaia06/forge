import { de } from './de';
import { en } from './en';
import { es } from './es';
import { it } from './it';
import { fr } from './fr';
import { ptPT } from './pt-PT';
import { ru } from './ru';
import type { Language } from './languages';
import type { PluralCategory } from './plurals';

type PluralForms = Partial<Record<PluralCategory, string>>;
type English = typeof en;

/** The shape every other language must fill: the same areas and keys, with a plural wherever English has one. */
export type Messages = {
  readonly [Area in keyof English]: {
    readonly [Key in keyof English[Area]]: English[Area][Key] extends string ? string : PluralForms;
  };
};

export type MessageKey = {
  [Area in keyof English & string]: `${Area}.${keyof English[Area] & string}`;
}[keyof English & string];

/** Missing languages read as English. Offer one in languages.ts only once it is here. */
export const messages: Partial<Record<Language, Messages>> = { en, 'pt-PT': ptPT, es, fr, de, it, ru };
