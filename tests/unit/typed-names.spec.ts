import { expect, test } from '@playwright/test';
import { exerciseText } from '../../src/domain/exercises/exerciseText';
import { resolveTypedName } from '../../src/domain/exercises/typedNames';

test('a group typed in the exercise language resolves to the stored English group', () => {
  const builtIn = ['Squat', 'Row', 'Rowing'];
  const label = (value: string) => ({ Squat: 'Agachamento', Row: 'Rowing', Rowing: 'Remo' })[value] ?? value;
  const resolve = (typed: string, existing = builtIn) => resolveTypedName(typed, existing, builtIn, 'pt-PT', label);

  expect(resolve(' agachamento ')).toBe('Squat');
  expect(resolve('Squat')).toBe('Squat');
  expect(resolve('Sled work')).toBe('Sled work');
  expect(resolve('Agachamento', [...builtIn, 'Agachamento'])).toBe('Agachamento');
  // What the user sees wins when it is also another group's English name.
  expect(resolve('Rowing')).toBe('Row');
  expect(resolveTypedName('Agachamento', builtIn, builtIn, 'en', label)).toBe('Agachamento');
});

test('equipment typed in the exercise language resolves to the stored English equipment', () => {
  const builtIn = ['Bodyweight', 'Barbell', 'Dumbbell'];
  const { equipment } = exerciseText('pt-PT');
  expect(resolveTypedName('barra', builtIn, builtIn, 'pt-PT', equipment)).toBe('Barbell');
  expect(resolveTypedName('Halteres', builtIn, builtIn, 'pt-PT', equipment)).toBe('Dumbbell');
  expect(resolveTypedName('Trenó do ginásio', builtIn, builtIn, 'pt-PT', equipment)).toBe('Trenó do ginásio');
});
