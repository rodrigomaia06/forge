import React from 'react';
import { AppState, Platform } from 'react-native';
import { ForgeConfirmationDialog } from '../components/ui';
import {
  clearCloudStatus,
  createSnapshot,
  refreshCloudStatus,
  recordBackupWarningShown,
  runAutomaticBackupIfDue,
  shouldWarnAboutBackup,
  type BackupState,
} from '../data/snapshotRepository';
import { runWhenIdle } from '../utils/idle';
import { useActiveWorkout } from './WorkoutContext';
import { useSettings } from './SettingsContext';
import { currentTranslate } from '../i18n/translate';
import { useT } from './LanguageContext';

/** Leave launch work (fonts, first render, catalogue) alone before checking backups. */
const LAUNCH_DELAY_MS = 8000;

type Warning = {
  title: string;
  message: string;
  /** iCloud is full: backing up again cannot help, but the copy can be turned off for now. */
  iCloudFull?: boolean;
};

function warningCopy(state: BackupState, autoBackupEnabled: boolean): Warning {
  const t = currentTranslate();
  if (state.lastError)
    return {
      title: t('dataTransfer.reminderFailedTitle'),
      message: t('dataTransfer.reminderFailedMessage'),
    };
  if (state.folderUnavailable)
    return {
      title: t('dataTransfer.reminderFolderTitle'),
      message: t('dataTransfer.reminderFolderMessage'),
    };
  if (state.cloud === 'no-space')
    return {
      title: t('dataTransfer.reminderFullTitle'),
      message: t('dataTransfer.reminderFullMessage'),
      iCloudFull: true,
    };
  if (state.cloud === 'error')
    return {
      title: t('dataTransfer.reminderCloudTitle'),
      message: t('dataTransfer.reminderCloudMessage'),
    };
  return {
    title: autoBackupEnabled ? t('dataTransfer.reminderDueTitle') : t('dataTransfer.reminderOffTitle'),
    message: t('dataTransfer.reminderDueMessage'),
  };
}

/**
 * Runs the weekly automatic backup when the app opens or returns to the
 * foreground, and shows the two-week reminder when backups are off or failing.
 * Work waits for an idle moment so it never competes with input.
 */
export function BackupScheduler() {
  const t = useT();
  const { ready, preferences, updatePreferences } = useSettings();
  const activeWorkout = useActiveWorkout();
  const inWorkout = React.useRef(false);
  inWorkout.current = Boolean(activeWorkout);
  const enabled = preferences.autoBackupEnabled;
  // The reason is kept, not the text, so the reminder follows a language change.
  const [due, setDue] = React.useState<BackupState | null>(null);
  const warning = due ? warningCopy(due, enabled) : null;
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<string | undefined>();
  const checking = React.useRef(false);

  const check = React.useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      await runAutomaticBackupIfDue(enabled);
      const state = await refreshCloudStatus();
      // Never interrupt a live workout; the reminder waits for the next open.
      if (inWorkout.current || !shouldWarnAboutBackup(state, enabled, new Date())) return;
      await recordBackupWarningShown();
      setFailed(undefined);
      setDue(state);
    } catch {
      /* Backup bookkeeping must never break the app. */
    } finally {
      checking.current = false;
    }
  }, [enabled]);

  React.useEffect(() => {
    if (Platform.OS === 'web' || !ready) return;
    let cancelIdle: (() => void) | undefined;
    const schedule = () => {
      cancelIdle?.();
      cancelIdle = runWhenIdle(() => void check(), 2000);
    };
    const launch = setTimeout(schedule, LAUNCH_DELAY_MS);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') schedule();
    });
    return () => {
      clearTimeout(launch);
      cancelIdle?.();
      subscription.remove();
    };
  }, [check, ready]);

  const turnOffICloud = (): void => {
    setBusy(true);
    void updatePreferences({ iCloudBackupEnabled: false })
      .then(() => clearCloudStatus())
      .then(() => setDue(null))
      .catch(() => setFailed(t('dataTransfer.reminderSettingFailed')))
      .finally(() => setBusy(false));
  };

  const backUpNow = (): void => {
    setBusy(true);
    setFailed(undefined);
    void createSnapshot('manual')
      .then(() => setDue(null))
      .catch((error: unknown) => setFailed(error instanceof Error ? error.message : currentTranslate()('dataTransfer.backupFailedSentence')))
      .finally(() => setBusy(false));
  };

  return (
    <ForgeConfirmationDialog
      visible={Boolean(warning)}
      busy={busy}
      error={failed}
      title={warning?.title ?? ''}
      message={warning?.message ?? ''}
      cancelLabel={warning?.iCloudFull ? t('common.done') : t('dataTransfer.notNow')}
      confirmLabel={warning?.iCloudFull ? t('dataTransfer.turnOffICloud') : t('dataTransfer.backUpNow')}
      confirmTone={warning?.iCloudFull ? 'neutral' : 'success'}
      onCancel={() => setDue(null)}
      onConfirm={warning?.iCloudFull ? turnOffICloud : backUpNow}
      testID="backup-reminder"
    />
  );
}
