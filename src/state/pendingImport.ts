import type { ImportReview } from '../data/importReview';
import type { ForgeDataTransfer } from '../data/transferFormat';

/**
 * Hands a picked data-dump transfer, and how much each of its items adds, from Backup & Export to the Import
 * selection screen without routing a large object through navigation params. It is a one-shot: the screen takes it
 * on mount and clears it.
 */
type PendingImport = { transfer: ForgeDataTransfer; newByItem: ImportReview['newByItem'] };
let pending: PendingImport | null = null;

export function setPendingImport(next: PendingImport): void {
  pending = next;
}

export function takePendingImport(): PendingImport | null {
  const taken = pending;
  pending = null;
  return taken;
}
