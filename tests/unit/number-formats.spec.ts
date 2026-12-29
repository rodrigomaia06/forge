import { expect, test } from '@playwright/test';
import { onePerLabel } from '../../src/domain/exercises/catalogSelectors';
import { exerciseText } from '../../src/domain/exercises/exerciseText';
import { formatProgressValue } from '../../src/domain/exercises/progressPresentation';
import { canonicalMeasurementText, displayMeasurementText } from '../../src/domain/exercises/tracking';
import { taxonomyText } from '../../src/i18n/taxonomy';
import { translator } from '../../src/i18n/translate';
import { formatDay, monthHeading, setFormattingLocale } from '../../src/utils/dateFormatters';
import { inputText, localNumbers } from '../../src/utils/numberFormat';

test.afterEach(() => setFormattingLocale(undefined));

test('a decimal comma is shown and accepted but never stored or grouped in a field', () => {
  setFormattingLocale('pt-PT');
  expect(inputText('62.5')).toBe('62,5');
  expect(inputText('12500.5')).toBe('12500,5');
  expect(canonicalMeasurementText('62,5', 'weight', 'metric')).toBe('62.5');
  expect(canonicalMeasurementText('62.5', 'weight', 'metric')).toBe('62.5');
  setFormattingLocale('en-US');
  expect(inputText('62.5')).toBe('62.5');
  expect(canonicalMeasurementText('62,5', 'weight', 'metric')).toBe('62.5');
});

test('shown numbers are localized, grouped and kept beside their unit', () => {
  setFormattingLocale('pt-PT');
  expect(localNumbers('12.5 km × 1:05:30')).toBe('12,5\u00a0km × 1:05:30');
  expect(formatProgressValue('volume', 10140, 'metric')).toBe('10\u00a0140\u00a0kg');
  setFormattingLocale('en-US');
  expect(localNumbers('1234.5 kg × 100')).toBe('1,234.5\u00a0kg × 100');
});

test('converted pounds round for display and typed decimals stay', () => {
  expect(displayMeasurementText('60', 'weight', 'imperial')).toBe('132.3');
  expect(displayMeasurementText('1000', 'weight', 'imperial')).toBe('2204.6');
  const typed = canonicalMeasurementText('70.25', 'weight', 'imperial');
  expect(displayMeasurementText(typed, 'weight', 'imperial')).toBe('70.25');
});

test('dates write a numbered month in full and capitalize headings', () => {
  const july = new Date(2026, 6, 15);
  setFormattingLocale('ru');
  expect(monthHeading(july)).toMatch(/^Июль 2026/);
  setFormattingLocale('pt-PT');
  expect(formatDay(new Date(2026, 5, 5))).toBe('05/06/2026');
});

test('joined equipment reads with "and", and muscles in sentence case', () => {
  expect(exerciseText('en').equipment('Dumbbell & Bench')).toBe('Dumbbell and bench');
  expect(exerciseText('ru').equipment('Barbell & Bench')).toMatch(/^\S+ и \p{Ll}+$/u);
  expect(taxonomyText(translator('en'), 'muscles', 'Lower Back')).toBe('Lower back');
  expect(translator('ru')('common.durationHours', { hours: 10, minutes: '00' })).toBe('10\u00a0ч\u00a000\u00a0м');
});

test('stored variants of one muscle give one option that keeps the selected value', () => {
  const label = (value: string) => taxonomyText(translator('en'), 'muscles', value);
  expect(onePerLabel(['Upper Back', 'upper-back'], label)).toEqual(['Upper Back']);
  expect(onePerLabel(['Upper Back', 'upper-back'], label, ['upper-back'])).toEqual(['upper-back']);
});
