import React, { useRef, useState } from 'react';

import { useT } from '../../state/LanguageContext';
import { ForgeConfirmationDialog } from './ForgeConfirmationDialog';

/**
 * Asks "Discard changes?" before a form sheet closes with unsaved edits (D3).
 * Spread `onBeforeClose`/`onBackRequest` and `overlay` onto `ForgeBottomSheet`;
 * `onDiscard` must close the sheet the same way its Close control does.
 * A clean sheet closes without a prompt; call `release()` right before closing
 * after a successful save so the saved edits do not raise it.
 */
export function useSheetDiscardGuard(isDirty: () => boolean, onDiscard: () => void): {
  onBeforeClose: () => boolean;
  /** Back dismisses the prompt first; otherwise defer to the sheet. */
  onBackRequest: () => boolean;
  overlay: React.ReactNode;
  release: () => void;
} {
  const [open, setOpen] = useState(false);
  const released = useRef(false);
  const t = useT();
  return {
    release: () => { released.current = true; },
    onBeforeClose: () => {
      if (released.current) {
        released.current = false;
        return true;
      }
      if (!isDirty()) return true;
      setOpen(true);
      return false;
    },
    onBackRequest: () => {
      if (!open) return false;
      setOpen(false);
      return true;
    },
    overlay: open ? (
      <ForgeConfirmationDialog
        presentation="embedded"
        visible
        title={t('common.discardChangesTitle')}
        message={t('common.editsNotSaved')}
        cancelLabel={t('common.keepEditing')}
        confirmLabel={t('common.discardChanges')}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          onDiscard();
        }}
        testID="discard-sheet-confirmation"
      />
    ) : undefined,
  };
}
