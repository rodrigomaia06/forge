/**
 * What the notice bar says about backups and local data, shared by Backup & export and the
 * reminder (`BackupScheduler.tsx`).
 */
import type { BackupState, SnapshotRunResult } from '../data/snapshotRepository';
import { currentTranslate } from '../i18n/translate';
import { relativeTime } from '../utils/relativeTime';
import type { NoticeInput } from './noticeQueue';

export function localDataErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/\.forge/i.test(message)) return message;
  // Matched against the data layer's messages, which stay English; only what is returned is translated.
  const t = currentTranslate();
  if (/unable to open database|prepareAsync|SQLiteError/i.test(message))
    return t('dataTransfer.errorSqliteOpen');
  if (/compatible|integrity|header/i.test(message)) return t('dataTransfer.errorSqliteInvalid');
  return t('dataTransfer.errorUnchanged');
}

/** False for a file Forge cannot read: the same file fails the same way again. */
export function canRetry(error: unknown): boolean {
  return !/\.forge|compatible|valid|integrity|header/i.test(
    error instanceof Error ? error.message : '',
  );
}

export function backupSavedNotice(cloud: SnapshotRunResult['cloud']): NoticeInput {
  const t = currentTranslate();
  const text = t('dataTransfer.backupSaved');
  if (cloud === 'pending') return { text, detail: t('dataTransfer.savedPending'), tone: 'success' };
  if (cloud === 'no-space') return { text, detail: t('dataTransfer.savedNoSpace'), tone: 'warning' };
  if (cloud === 'error' || cloud === 'unavailable')
    return { text, detail: t('dataTransfer.savedCloudFailed'), tone: 'warning' };
  return { text, tone: 'success' };
}

export function backupFailedNotice(error: unknown, retry: () => void): NoticeInput {
  const t = currentTranslate();
  return {
    text: t('dataTransfer.backupFailed'),
    detail: localDataErrorMessage(error),
    tone: 'failure',
    action: { label: t('common.retry'), onPress: retry },
  };
}

/** Why the two-week reminder shows, in one line and at most one more. */
export function backupReminderNotice(
  state: BackupState,
  autoBackupEnabled: boolean,
  now: number = Date.now(),
): { text: string; detail?: string; iCloudFull?: boolean } {
  const t = currentTranslate();
  if (state.lastError) return { text: t('dataTransfer.reminderFailedTitle') };
  if (state.folderUnavailable)
    return {
      text: t('dataTransfer.reminderFolderTitle'),
      detail: t('dataTransfer.reminderFolderMessage'),
    };
  if (state.cloud === 'no-space')
    return {
      text: t('dataTransfer.reminderFullTitle'),
      detail: t('dataTransfer.reminderFullMessage'),
      iCloudFull: true,
    };
  if (state.cloud === 'error')
    return {
      text: t('dataTransfer.reminderCloudTitle'),
      detail: t('dataTransfer.reminderCloudMessage'),
    };
  return {
    text: state.lastSuccessAt
      ? t('dataTransfer.lastBackup', { time: timeSince(Date.parse(state.lastSuccessAt), now) })
      : t('dataTransfer.noBackupYet'),
    detail: autoBackupEnabled ? undefined : t('dataTransfer.reminderOffTitle'),
  };
}

/** The reminder says how long it has been, where a list would show the date. */
function timeSince(atMs: number, now: number): string {
  const days = Math.floor((now - atMs) / 86_400_000);
  return days > 1 ? currentTranslate()('history.daysAgo', { count: days }) : relativeTime(atMs, now);
}
