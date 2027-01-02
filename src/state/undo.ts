/**
 * The bar with Undo that follows a delete, a replacement or a reset. The contexts act at once and offer
 * the way back here; `restore` must apply to the data of that moment, never write an old snapshot.
 * Anything that rewrites the stored data (an import, a restored backup, Delete all data) ends every offer.
 */
import { useCallback } from 'react';
import { subscribePersistenceReset, subscribePersistenceRewrite } from '../data/persistenceLifecycle';
import { useT } from './LanguageContext';
import { useNotice } from './NoticeContext';

export interface UndoInput {
  /** What happened, for example "Upper push deleted". Shorten names with `shortName`. */
  text: string;
  detail?: string;
  /** The name for "Could not restore {name}". */
  name: string;
  /** Belongs to the running workout, so finishing or discarding it ends the offer. */
  live?: boolean;
  /** Puts the data back and returns false when that could not be stored; Try again calls it again. */
  restore: () => boolean | Promise<boolean>;
}

export interface UndoOffer {
  /** Takes the bar away, unless Undo was already used: then it does nothing and returns false. */
  end: () => boolean;
}

interface OpenOffer {
  live: boolean;
  cancel: () => void;
}

const offers = new Set<OpenOffer>();

/** Ends the offers of the running workout, or every offer. */
export function endUndo(scope: 'live' | 'all' = 'all'): void {
  [...offers].forEach((offer) => {
    if (scope === 'all' || offer.live) offer.cancel();
  });
}

subscribePersistenceRewrite(endUndo);
subscribePersistenceReset(endUndo);

const NAME_LIMIT = 28;

/** Keeps the word after a long name ("deleted") inside the two lines of the bar. */
export function shortName(name: string): string {
  const letters = Array.from(name.trim());
  return letters.length > NAME_LIMIT
    ? `${letters.slice(0, NAME_LIMIT - 1).join('').trimEnd()}…`
    : letters.join('');
}

export function useUndo() {
  const { showNotice, dismissNotice } = useNotice();
  const t = useT();

  const offerUndo = useCallback(
    (input: UndoInput): UndoOffer => {
      let notice = '';
      let used = false;
      let ended = false;
      const close = () => offers.delete(offer);
      const undo = async (): Promise<void> => {
        if (used || ended) return;
        used = true;
        const restored = await Promise.resolve()
          .then(input.restore)
          .catch(() => false);
        if (restored || ended) return void close();
        used = false;
        // The data stays here until it is back or the user closes the bar.
        notice = showNotice({
          tone: 'failure',
          text: t('common.restoreFailed', { name: shortName(input.name) }),
          action: { label: t('common.retry'), onPress: () => void undo() },
          onDismiss: close,
        });
      };
      const offer: OpenOffer = {
        live: input.live ?? false,
        cancel: () => {
          ended = true;
          close();
          dismissNotice(notice);
        },
      };
      offers.add(offer);
      notice = showNotice({
        text: input.text,
        detail: input.detail,
        action: { label: t('common.undo'), onPress: () => void undo() },
        onDismiss: close,
        testID: 'undo-notice',
      });
      return {
        end: () => {
          if (used) return false;
          offer.cancel();
          return true;
        },
      };
    },
    [dismissNotice, showNotice, t],
  );

  /** A delete that could not be stored: the record is back, and the bar can try again. */
  const deleteFailed = useCallback(
    (name: string, retry: () => void): void => {
      showNotice({
        tone: 'failure',
        text: t('common.deleteFailed', { name: shortName(name) }),
        action: { label: t('common.retry'), onPress: retry },
      });
    },
    [showNotice, t],
  );

  return { offerUndo, deleteFailed };
}
