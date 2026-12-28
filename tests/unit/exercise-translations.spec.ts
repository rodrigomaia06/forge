import { expect, test } from '@playwright/test';
import { catalogTaxonomies, exerciseCatalog } from '../../src/data/exerciseCatalog';
import { exerciseText } from '../../src/domain/exercises/exerciseText';
import { exerciseTranslations } from '../../src/i18n/exercises';
import type { ExerciseTranslations } from '../../src/i18n/exercises/types';
import { EXERCISE_LANGUAGES, type Language } from '../../src/i18n/languages';

const entries = Object.entries(exerciseTranslations) as [Language, ExerciseTranslations][];
const variationParts = new Set(
  exerciseCatalog.flatMap((item) => [
    ...(item.variation ? [item.variation, ...item.variation.split(' · ')] : []),
    ...Object.values(item.variationFacets ?? {}).flat(),
  ]),
);
// The variation palette adds these two itself.
for (const value of ['Assisted', 'Band', 'Machine']) variationParts.add(value);

test('every offered exercise language is translated', () => {
  for (const language of EXERCISE_LANGUAGES)
    if (language !== 'en') expect(exerciseTranslations[language], language).toBeDefined();
});

for (const [language, table] of entries) {
  test(`${language}: covers exactly the catalogue, with no blank text`, () => {
    const expected = {
      names: exerciseCatalog.map((item) => item.id),
      groups: [...new Set(exerciseCatalog.map((item) => item.group))],
      variations: [...variationParts],
      equipment: (catalogTaxonomies.equipment as { id: string }[]).map((item) => item.id),
    };
    for (const [kind, keys] of Object.entries(expected)) {
      const values = table[kind as keyof typeof expected];
      expect(Object.keys(values).sort(), kind).toEqual([...keys].sort());
      for (const [key, value] of Object.entries(values)) expect(value, `${kind} ${key}`).toBe(value.trim());
      expect(Object.values(values).filter((value) => !value), kind).toEqual([]);
    }
  });

  test(`${language}: no two exercises share a name`, () => {
    const seen = new Map<string, string>();
    for (const [id, name] of Object.entries(table.names)) {
      const key = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      expect(seen.get(key), `${id}: ${name}`).toBeUndefined();
      seen.set(key, id);
    }
    // Two groups with one name would read as a duplicated card.
    expect(new Set(Object.values(table.groups)).size).toBe(Object.keys(table.groups).length);
  });

  test(`${language}: leaves custom exercises as typed`, () => {
    const text = exerciseText(language);
    expect(text.catalogName({ id: 'custom-1', name: 'Barbell Row' })).toBe('Barbell Row');
    expect(text.name({ name: 'Barbell Row' })).toBe('Barbell Row');
  });
}
