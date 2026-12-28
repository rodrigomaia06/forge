import { en } from './en';
import { ptPT } from './pt-PT';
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
export const messages: Partial<Record<Language, Messages>> = { en, 'pt-PT': ptPT };
