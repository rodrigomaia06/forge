import React from 'react';
import { ForgeConfirmationDialog } from '../components/ui';
import { shareScopedItem, type ShareScope } from '../data/scopedTransfer';
import { currentTranslate } from '../i18n/translate';
import { useT } from '../state/LanguageContext';

/**
 * Fire-and-forget share of a single item via the OS share sheet. Shows a Forge
 * notice if sharing is unavailable or the item vanished; a user dismissing the
 * share sheet resolves normally and shows nothing. Render `notice` once in the screen.
 */
export function useShareItem(): { share: (scope: ShareScope) => void; notice: React.ReactElement } {
  const t = useT();
  const [failure, setFailure] = React.useState<string | null>(null);
  const share = React.useCallback((scope: ShareScope) => {
    void shareScopedItem(scope).catch((error) => {
      // Only the app's own message is shown; anything else is a raw error text.
      const unavailable = currentTranslate()('dataTransfer.sharingUnavailable');
      setFailure(error instanceof Error && error.message === unavailable ? unavailable : currentTranslate()('share.failedMessage'));
    });
  }, []);
  const close = () => setFailure(null);
  const notice = (
    <ForgeConfirmationDialog
      visible={failure !== null}
      title={t('dataTransfer.couldNotShare')}
      message={failure ?? ''}
      cancelLabel={t('common.ok')}
      confirmLabel={t('common.ok')}
      confirmTone="neutral"
      showCancel={false}
      onCancel={close}
      onConfirm={close}
      testID="share-failed-notice"
    />
  );
  return { share, notice };
}
