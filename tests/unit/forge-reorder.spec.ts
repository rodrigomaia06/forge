import { expect, test } from '@playwright/test';
import type { ViewProps } from 'react-native';
import { moveListItem, reorderAccessibility } from '../../src/components/ui/forgeReorder';

test('accessible reorder uses the same bounded move as drag and keeps every row', () => {
  const rows = ['one', 'two', 'three'];
  let reordered = rows;
  const actions = reorderAccessibility(0, rows.length, (direction) => {
    reordered = moveListItem(rows, 0, direction);
  });
  const activate = (actionName: string) => actions.onAccessibilityAction?.({
    nativeEvent: { actionName },
  } as Parameters<NonNullable<ViewProps['onAccessibilityAction']>>[0]);

  expect(actions.accessibilityActions).toEqual([{ name: 'moveDown', label: 'Move down' }]);
  activate('moveUp');
  expect(reordered).toBe(rows);
  activate('moveDown');
  expect(reordered).toEqual(['two', 'one', 'three']);
  expect(moveListItem(rows, 2, 3)).toBe(rows);
});
