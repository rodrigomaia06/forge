import React from 'react';
import { shareScopedItem, type ShareScope } from '../data/scopedTransfer';
import { currentTranslate } from '../i18n/translate';
import { useNotice } from '../state/NoticeContext';

/**
 * Fire-and-forget share of a single item via the OS share sheet. A failure shows
 * in the notice bar; a user dismissing the share sheet resolves normally and
 * shows nothing.
 */
export function useShareItem(): { share: (scope: ShareScope) => void } {
  const { showNotice, dismissNotice } = useNotice();
  const sharing = React.useRef(false);
  const failure = React.useRef('');
  const share = React.useCallback(
    (scope: ShareScope) => {
      if (sharing.current) return;
      sharing.current = true;
      dismissNotice(failure.current);
      void shareScopedItem(scope)
        .catch((error) => {
          const t = currentTranslate();
          // Only the app's own message is shown; anything else is a raw error text.
          const unavailable = t('dataTransfer.sharingUnavailable');
          const retryable = !(error instanceof Error && error.message === unavailable);
          failure.current = showNotice({
            text: t('dataTransfer.couldNotShare'),
            detail: retryable ? undefined : unavailable,
            tone: 'failure',
            action: retryable ? { label: t('common.retry'), onPress: () => share(scope) } : undefined,
            testID: 'share-failed-notice',
          });
        })
        .finally(() => {
          sharing.current = false;
        });
    },
    [dismissNotice, showNotice],
  );
  return { share };
}
