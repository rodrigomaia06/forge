import { expect, test } from '@playwright/test';
import { parseSettingsPreferences } from '../../src/data/settingsPreferences';
import { messages } from '../../src/i18n/messages';
import { en } from '../../src/i18n/en';
import {
  INTERFACE_LANGUAGES,
  resolveExerciseLanguage,
  resolveFormattingLocale,
  resolveInterfaceLanguage,
  type Language,
} from '../../src/i18n/languages';
import { PLURAL_CATEGORIES, pluralCategory } from '../../src/i18n/plurals';
import { taxonomyText } from '../../src/i18n/taxonomy';
import { translator } from '../../src/i18n/translate';
import { bundledCatalogTaxonomies } from '../../src/data/catalog/loadCatalog';
import { defaultSettingsPreferences } from '../../src/data/settingsDefaults';
import { dateFormatter, setFormattingLocale } from '../../src/utils/dateFormatters';

const both: Language[] = ['en', 'pt-PT'];

test('resolves the phone language, with English for anything not offered', () => {
  expect(resolveInterfaceLanguage('system', 'pt-PT', both)).toBe('pt-PT');
  expect(resolveInterfaceLanguage('system', 'pt-BR', both)).toBe('pt-PT');
  expect(resolveInterfaceLanguage('system', 'pt', both)).toBe('pt-PT');
  expect(resolveInterfaceLanguage('system', 'pt_BR', both)).toBe('pt-PT');
  expect(resolveInterfaceLanguage('system', 'ja-JP', both)).toBe('en');
  expect(resolveInterfaceLanguage('system', 'pt-PT', ['en'])).toBe('en');
  expect(resolveInterfaceLanguage('en', 'pt-PT', both)).toBe('en');
  expect(resolveInterfaceLanguage('de', 'pt-PT', both)).toBe('en');
});

test('exercise language follows the interface choice, even one the interface cannot show yet', () => {
  expect(resolveExerciseLanguage('interface', 'system', 'pt-BR', both)).toBe('pt-PT');
  expect(resolveExerciseLanguage('interface', 'en', 'pt-PT', both)).toBe('en');
  expect(resolveExerciseLanguage('pt-PT', 'en', 'en-US', both)).toBe('pt-PT');
  expect(resolveExerciseLanguage('en', 'pt-PT', 'pt-PT', both)).toBe('en');
  expect(resolveExerciseLanguage('interface', 'system', 'pt-PT', ['en'])).toBe('en');
});

test('dates and numbers speak the interface language and keep the region', () => {
  expect(resolveFormattingLocale('en', 'en-GB')).toBe('en-GB');
  expect(resolveFormattingLocale('en', 'pt-PT')).toBe('en-PT');
  expect(resolveFormattingLocale('en', 'zh-Hant-TW')).toBe('en-TW');
  expect(resolveFormattingLocale('en', 'ja')).toBe('en');
  expect(resolveFormattingLocale('pt-PT', 'pt-BR')).toBe('pt-PT');
  expect(resolveFormattingLocale('es', 'es-MX')).toBe('es-MX');
  try {
    setFormattingLocale('pt-PT');
    expect(dateFormatter({ month: 'long' }).format(new Date(2026, 0, 15))).toBe('janeiro');
    setFormattingLocale('en-US');
    expect(dateFormatter({ month: 'long' }).format(new Date(2026, 0, 15))).toBe('January');
  } finally {
    setFormattingLocale(undefined);
  }
});

test('missing or unknown saved languages return to the defaults', () => {
  const parse = (value: object) => {
    const { interfaceLanguage, exerciseLanguage } = parseSettingsPreferences(JSON.stringify(value));
    return [interfaceLanguage, exerciseLanguage];
  };
  expect(parse({})).toEqual(['system', 'interface']);
  expect(parse({ interfaceLanguage: 'klingon', exerciseLanguage: 4 })).toEqual(['system', 'interface']);
  expect(parse({ interfaceLanguage: 'en', exerciseLanguage: 'en' })).toEqual(['en', 'en']);
});

test('plural categories follow each language', () => {
  const ru = (...counts: number[]) => counts.map((count) => pluralCategory('ru', count));
  expect(ru(1, 21, 101)).toEqual(['one', 'one', 'one']);
  expect(ru(2, 3, 4, 22, 104)).toEqual(['few', 'few', 'few', 'few', 'few']);
  expect(ru(0, 5, 11, 12, 14, 20, 111, 112)).toEqual(Array(8).fill('many'));
  expect(ru(1.5)).toEqual(['other']);
  expect([0, 1, 2].map((count) => pluralCategory('fr', count))).toEqual(['one', 'one', 'other']);
  expect([0, 1, 2].map((count) => pluralCategory('pt-PT', count))).toEqual(['other', 'one', 'other']);
  expect([0, 1, 2].map((count) => pluralCategory('en', count))).toEqual(['other', 'one', 'other']);
  // Node has the real CLDR data that Hermes lacks.
  for (const language of Object.keys(PLURAL_CATEGORIES) as Language[]) {
    const rules = new Intl.PluralRules(language);
    for (let count = 0; count < 250; count += 1)
      expect(pluralCategory(language, count), `${language} ${count}`).toBe(rules.select(count));
  }
});

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

test('every translated message keeps its parameters and has the plural forms its language needs', () => {
  for (const language of INTERFACE_LANGUAGES) expect(messages[language], language).toBeDefined();
  for (const [language, table] of Object.entries(messages) as [Language, typeof en][]) {
    for (const [area, entries] of Object.entries(en)) {
      const translated = table[area as keyof typeof en] as Record<string, unknown>;
      expect(Object.keys(translated).sort(), `${language} ${area}`).toEqual(Object.keys(entries).sort());
      for (const [key, english] of Object.entries(entries as Record<string, string | Record<string, string>>)) {
        const value = translated[key];
        const label = `${language} ${area}.${key}`;
        if (typeof english === 'string') {
          expect(String(value).trim(), label).not.toBe('');
          expect([...new Set(placeholders(String(value)))], label).toEqual([...new Set(placeholders(english))]);
          continue;
        }
        const forms = value as Record<string, string>;
        for (const category of PLURAL_CATEGORIES[language]) expect(forms[category], `${label} ${category}`).toBeTruthy();
        const allowed = new Set([...placeholders(english.other), '{count}']);
        for (const form of Object.values(forms))
          for (const name of placeholders(form)) expect(allowed.has(name), `${label} ${name}`).toBe(true);
      }
    }
  }
});

test('taxonomy labels cover the catalogue and leave typed text alone', () => {
  for (const kind of ['muscles', 'categories'] as const)
    expect(en[kind]).toEqual(
      Object.fromEntries((bundledCatalogTaxonomies[kind] as { id: string; label: string }[]).map(({ id, label }) => [id, label])),
    );
  expect(en.workoutTypes).toEqual(
    Object.fromEntries(defaultSettingsPreferences.workoutTypes.map(({ id, name }) => [id, name])),
  );
  const t = translator('pt-PT');
  expect(taxonomyText(t, 'muscles', 'Front Delts')).toBe('Deltoide anterior');
  expect(taxonomyText(t, 'workoutTypes', 'Strength')).toBe('Força');
  expect(taxonomyText(t, 'workoutTypes', 'My Tuesday thing')).toBe('My Tuesday thing');
});
