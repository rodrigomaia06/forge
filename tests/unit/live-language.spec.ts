import { expect, test } from '@playwright/test';
import { setTagText } from '../../src/domain/workouts/setPresentation';
import { describeImplausibleSetValue } from '../../src/domain/workouts/setPlausibility';
import { setCurrentLanguage } from '../../src/i18n/translate';

test('live workout helpers translate labels and leave stored values alone', () => {
  const issue = { exerciseId: 'a', exerciseName: 'Supino', setNumber: 2, kind: 'reps', value: 500, reason: 'limit' } as const;
  try {
    expect(setTagText('Warm Up')).toBe('Warm-up');
    expect(describeImplausibleSetValue(issue)).toBe('Supino, set\u00a02: 500\u00a0reps');
    setCurrentLanguage('pt-PT');
    expect(setTagText('warm-up')).toBe('Aquecimento');
    expect(setTagText('My tag')).toBe('My tag');
    expect(describeImplausibleSetValue(issue)).toBe('Supino, série\u00a02: 500\u00a0reps');
  } finally {
    setCurrentLanguage('en');
  }
});
