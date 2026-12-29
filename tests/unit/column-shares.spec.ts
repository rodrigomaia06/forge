import { expect, test } from '@playwright/test';
import { columnShares } from '../../src/domain/exercises/columnShares';
import { exerciseText } from '../../src/domain/exercises/exerciseText';

test('no column takes three lines when two are enough for all', () => {
  // "Machine and / weight plate", "Added weight / + reps", "Strength"
  expect(columnShares(['Machine and weight plate', 'Added weight + reps', 'Strength'])).toEqual([12, 12, 8]);
});

test('texts that fit stay on one line, and a word is never broken', () => {
  expect(columnShares(['Cable', 'Weight + reps', 'Strength'])).toEqual([8, 13, 8]);
  expect(columnShares(['Dumbbell and bench', 'Weight + reps', 'Strength'])).toEqual([9, 13, 8]);
  expect(Math.min(...columnShares(['Gewichtheberschuhe', 'Zusatzgewicht + Wdh.', 'Krafttraining']))).toBeGreaterThanOrEqual(13);
});

test('a list of equipment reads as a sentence', () => {
  expect(exerciseText('en').equipment('Machine & Weight Plate')).toBe('Machine and weight plate');
  expect(exerciseText('en').equipment('Dumbbell & EZ Bar')).toBe('Dumbbell and EZ Bar');
  expect(exerciseText('en').equipment('Weight Plate')).toBe('Weight Plate');
});
