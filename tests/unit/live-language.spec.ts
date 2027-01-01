import { expect, test } from '@playwright/test';
import { setTagText } from '../../src/domain/workouts/setPresentation';
import { setCurrentLanguage } from '../../src/i18n/translate';

test('live workout helpers translate labels and leave stored values alone', () => {
  try {
    expect(setTagText('Warm Up')).toBe('Warm-up');
    setCurrentLanguage('pt-PT');
    expect(setTagText('warm-up')).toBe('Aquecimento');
    expect(setTagText('My tag')).toBe('My tag');
  } finally {
    setCurrentLanguage('en');
  }
});
