import { useCallback, useRef } from 'react';

/**
 * Defers an action until a Forge sheet has fully closed. Only for an action that
 * opens a second native Modal (another sheet, or a screen that opens one on
 * arrival) or a system sheet, picker or share sheet: iOS drops one presented
 * while the source sheet is still dismissing. Also for an action that removes
 * the part of the screen the sheet itself is rendered in. Anything else
 * (navigation, saving, deleting) runs at the tap, while the sheet leaves.
 *
 * Register the action with `runAfterClose`, close the sheet, and wire `onClosed`
 * to the sheet's `onClosed` prop so it runs once the sheet is gone.
 */
export function useAfterSheetClose(): {
  runAfterClose: (action: () => void) => void;
  onClosed: () => void;
} {
  const pending = useRef<null | (() => void)>(null);
  const runAfterClose = useCallback((action: () => void) => {
    pending.current = action;
  }, []);
  const onClosed = useCallback(() => {
    const action = pending.current;
    pending.current = null;
    action?.();
  }, []);
  return { runAfterClose, onClosed };
}
