/** One language's exercise text. Keys are catalogue ids, or the English value where the catalogue has no id. */
export interface ExerciseTranslations {
  /** By stable exercise id. Unique within a language: people tell exercises apart by name. */
  names: Readonly<Record<string, string>>;
  /** By English movement group. */
  groups: Readonly<Record<string, string>>;
  /** By English variation, plus every variation facet value on its own. */
  variations: Readonly<Record<string, string>>;
  /** By equipment id. */
  equipment: Readonly<Record<string, string>>;
  /** Marks an assisted movement next to its equipment. */
  assisted: string;
  /** Word used in a short name -> words people may still type for it. Search only, never shown. */
  searchAliases?: Readonly<Record<string, string>>;
  /** Short words search ignores in this language, unaccented and lower case. */
  searchStopWords: readonly string[];
}
