import { expect, test } from '@playwright/test';
import { setTagText } from '../../src/domain/workouts/setPresentation';
import { describeImplausibleSetValue } from '../../src/domain/workouts/setPlausibility';
import { setCurrentLanguage } from '../../src/i18n/translate';

test('live workout helpers translate labels and leave stored values alone', () => {
  const issue = { exerciseId: 'a', exerciseName: 'Supino', setNumber: 2, kind: 'reps', value: 500, reason: 'limit' } as const;
  try {
    expect(setTagText('Warm Up')).toBe('Warm Up');
    expect(describeImplausibleSetValue(issue)).toBe('Supino, set 2: 500 reps');
    setCurrentLanguage('pt-PT');
    expect(setTagText('warm-up')).toBe('Aquecimento');
    expect(setTagText('My tag')).toBe('My tag');
    expect(describeImplausibleSetValue(issue)).toBe('Supino, série 2: 500 reps');
  } finally {
    setCurrentLanguage('en');
  }
});
