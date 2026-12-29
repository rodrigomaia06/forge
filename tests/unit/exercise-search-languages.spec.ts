import { expect, test } from '@playwright/test';
import { exerciseCatalog, type ExerciseCatalogItem } from '../../src/data/exerciseCatalog';
import { catalogSearchKey, filterCatalog } from '../../src/domain/exercises/catalogSelectors';
import { createExerciseSnapshot } from '../../src/domain/exercises/exerciseSnapshot';
import { exerciseText } from '../../src/domain/exercises/exerciseText';

const ids = (query: string, language?: 'en' | 'pt-PT', items = exerciseCatalog) =>
  filterCatalog(items, { query, language, includeGroupInSearch: true }).map((item) => item.id);

test('finds Portuguese names with or without accents and joining words', () => {
  expect(ids('Supino com barra', 'pt-PT')[0]).toBe('barbell-bench-press');
  expect(ids('supino barra', 'pt-PT')[0]).toBe('barbell-bench-press');
  expect(ids('elevacoes', 'pt-PT')[0]).toBe('pull-up');
  expect(ids('ELEVAÇÕES', 'pt-PT')).toEqual(ids('elevacoes', 'pt-PT'));
  expect(ids('gémeos', 'pt-PT')).toEqual(ids('gemeos', 'pt-PT'));
  expect(ids('peito', 'pt-PT')).toContain('barbell-bench-press');
});

test('finds short Portuguese names by the longer words they leave out', () => {
  expect(ids('alongamento gémeos', 'pt-PT')).toContain('calf-stretch');
  expect(ids('elevação de gémeos', 'pt-PT')).toContain('seated-calf-raise');
  expect(ids('extensão de tríceps na polia', 'pt-PT')).toContain('cable-triceps-pushdown');
  expect(ids('supino com pega fechada', 'pt-PT')).toContain('close-grip-bench-press');
  expect(ids('automassagem gémeos', 'pt-PT')).toContain('foam-roll-calves');
});

test('English still works in another exercise language and keeps its own ranking', () => {
  for (const query of ['barbell bench press', 'romanian deadlift', 'lat pulldown', 'ohp'])
    expect(ids(query, 'pt-PT')[0], query).toBe(ids(query)[0]);
  for (const query of ['press', 'curl barbell', 'dumbell row', 'rdl', 'chest']) {
    expect(ids(query, 'en'), query).toEqual(ids(query));
  }
  expect(ids('supino')).not.toContain('barbell-bench-press');
});

test('matches names in non-Latin scripts', () => {
  expect(catalogSearchKey('Жим лёжа — штанга')).toBe('жим лежа штанга');
  const custom: ExerciseCatalogItem = { ...exerciseCatalog[0], id: 'custom-1', name: 'Жим лёжа', aliases: [], searchTerms: [] };
  expect(ids('жим лежа', 'en', [...exerciseCatalog, custom])).toEqual(['custom-1']);
});

test('translates by id for display and leaves the stored record alone', () => {
  const text = exerciseText('pt-PT');
  const item = exerciseCatalog.find(({ id }) => id === 'barbell-bench-press')!;
  const snapshot = createExerciseSnapshot(item);
  const record = { exerciseId: item.id, name: item.name, exerciseSnapshot: snapshot };
  const before = JSON.stringify(record);
  expect(text.name(record)).toBe('Supino com barra');
  expect(text.name({ name: item.name, exerciseSnapshot: snapshot })).toBe('Supino com barra');
  expect(text.metadata(snapshot)).not.toBeNull();
  expect(JSON.stringify(record)).toBe(before);
  expect(snapshot.name).toBe('Barbell Bench Press');
});

test('names picker-composed variations but not edited ones', () => {
  const text = exerciseText('pt-PT');
  const derived = { id: 'custom-derived-pull-up-grip-neutral', name: 'Weighted Neutral Pull-Up', group: 'Pull-Up', variation: 'Weighted · Neutral' };
  expect(text.catalogName(derived)).not.toBe(derived.name);
  expect(text.catalogName(derived)).toContain(text.group('Pull-Up'));
  expect(text.catalogName({ ...derived, name: 'My pull-up' })).toBe('My pull-up');
});

test('browsing lists groups alphabetically in the exercise language, and as before in English', () => {
  expect(ids('', 'en')).toEqual(exerciseCatalog.map((item) => item.id));
  const text = exerciseText('pt-PT');
  const groups = [...new Set(filterCatalog(exerciseCatalog, { language: 'pt-PT' }).map((item) => text.group(item.group)))];
  expect(groups.slice(0, 3)).toEqual([...groups].sort((a, b) => a.localeCompare(b, 'pt-PT')).slice(0, 3));
  expect(groups.indexOf('Agachamento')).toBeLessThan(groups.indexOf('Supino'));
});

test('composed modifiers drop their capital mid-name, proper names keep it', () => {
  const derived = (variation: string) => ({ id: 'custom-derived-x', name: `${variation} Pull-Up`, group: 'Pull-Up', variation });
  expect(exerciseText('fr').catalogName(derived('Machine'))).toContain('(machine)');
  expect(exerciseText('fr').catalogName(derived('Smith Machine'))).toContain('(Smith machine)');
  expect(exerciseText('pt-PT').catalogName(derived('Zottman'))).toContain('(Zottman)');
});
