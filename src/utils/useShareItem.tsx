import React from 'react';
import { ForgeConfirmationDialog } from '../components/ui';
import { shareScopedItem, type ShareScope } from '../data/scopedTransfer';

/**
 * Fire-and-forget share of a single item via the OS share sheet. Shows a Forge
 * notice if sharing is unavailable or the item vanished; a user dismissing the
 * share sheet resolves normally and shows nothing. Render `notice` once in the screen.
 */
export function useShareItem(): { share: (scope: ShareScope) => void; notice: React.ReactElement } {
  const [failure, setFailure] = React.useState<string | null>(null);
  const share = React.useCallback((scope: ShareScope) => {
    void shareScopedItem(scope).catch((error) => {
      const message = error instanceof Error ? error.message : '';
      setFailure(message || 'Sharing is not available on this device.');
    });
  }, []);
  const close = () => setFailure(null);
  const notice = (
    <ForgeConfirmationDialog
      visible={failure !== null}
      title="Could not share"
      message={failure ?? ''}
      cancelLabel="Done"
      confirmLabel="Done"
      confirmTone="neutral"
      showCancel={false}
      onCancel={close}
      onConfirm={close}
      testID="share-failed-notice"
    />
  );
  return { share, notice };
}
