import type { ViewProps } from 'react-native';

export function moveListItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return items;
  const reordered = [...items];
  const [item] = reordered.splice(from, 1);
  reordered.splice(to, 0, item);
  return reordered;
}

/** VoiceOver and TalkBack expose these actions without a drag gesture. */
export function reorderAccessibility(
  index: number,
  count: number,
  onMove: ((direction: -1 | 1) => void) | undefined,
): Pick<ViewProps, 'accessibilityActions' | 'onAccessibilityAction'> {
  if (!onMove || index < 0 || index >= count) return {};
  const accessibilityActions = [
    ...(index > 0 ? [{ name: 'moveUp', label: 'Move up' }] : []),
    ...(index < count - 1 ? [{ name: 'moveDown', label: 'Move down' }] : []),
  ];
  return {
    accessibilityActions,
    onAccessibilityAction: ({ nativeEvent }) => {
      if (nativeEvent.actionName === 'moveUp' && index > 0) onMove(-1);
      if (nativeEvent.actionName === 'moveDown' && index < count - 1) onMove(1);
    },
  };
}
