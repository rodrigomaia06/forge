import React from 'react';
import { AppState, Platform } from 'react-native';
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
import { useNotice, type NoticeInput } from './NoticeContext';
import { backupFailedNotice, backupReminderNotice, backupSavedNotice } from './noticeCopy';
import { currentTranslate } from '../i18n/translate';
import { useT } from './LanguageContext';

/** Leave launch work (fonts, first render, catalogue) alone before checking backups. */
const LAUNCH_DELAY_MS = 8000;

/**
 * Runs the weekly automatic backup when the app opens or returns to the foreground, and shows the
 * two-week reminder in the notice bar when backups are off or failing. Work waits for an idle
 * moment so it never competes with input.
 */
export function BackupScheduler() {
  const t = useT();
  const { ready, preferences, updatePreferences } = useSettings();
  const { showNotice, updateNotice, dismissNotice } = useNotice();
  const activeWorkout = useActiveWorkout();
  const inWorkout = React.useRef(false);
  inWorkout.current = Boolean(activeWorkout);
  const enabled = preferences.autoBackupEnabled;
  const reminder = React.useRef<{ id: string; state: BackupState } | null>(null);
  const working = React.useRef(false);
  const checking = React.useRef(false);

  const turnOffICloud = (): void => {
    void updatePreferences({ iCloudBackupEnabled: false })
      .then((saved) => {
        if (!saved) throw new Error('setting not saved');
        return clearCloudStatus();
      })
      .catch(() => {
        showNotice({
          text: currentTranslate()('dataTransfer.reminderSettingFailed'),
          tone: 'failure',
          action: { label: currentTranslate()('common.retry'), onPress: turnOffICloud },
          testID: 'backup-reminder',
        });
      });
  };

  const backUp = (): void => {
    if (working.current) return;
    working.current = true;
    const id = showNotice({
      text: currentTranslate()('dataTransfer.backingUp'),
      busy: true,
      testID: 'backup-reminder',
    });
    void createSnapshot('manual')
      .then((result) => updateNotice(id, backupSavedNotice(result.cloud)))
      .catch((error: unknown) => updateNotice(id, backupFailedNotice(error, backUp)))
      .finally(() => {
        working.current = false;
      });
  };

  const reminderNotice = (state: BackupState): NoticeInput => {
    const { iCloudFull, ...copy } = backupReminderNotice(state, enabled);
    return {
      ...copy,
      tone: 'warning',
      icon: 'database-export',
      sticky: true,
      waits: true,
      action: iCloudFull
        ? { label: currentTranslate()('dataTransfer.turnOffICloud'), onPress: turnOffICloud }
        : { label: currentTranslate()('dataTransfer.backUpShort'), onPress: backUp },
      testID: 'backup-reminder',
    };
  };

  const check = async (): Promise<void> => {
    if (checking.current) return;
    checking.current = true;
    try {
      await runAutomaticBackupIfDue(enabled);
      const state = await refreshCloudStatus();
      // Never interrupt a live workout; the reminder waits for the next open.
      if (inWorkout.current || !shouldWarnAboutBackup(state, enabled, new Date())) return;
      await recordBackupWarningShown();
      reminder.current = { id: showNotice(reminderNotice(state)), state };
    } catch {
      /* Backup bookkeeping must never break the app. */
    } finally {
      checking.current = false;
    }
  };
  const checkRef = React.useRef(check);
  checkRef.current = check;

  React.useEffect(() => {
    if (Platform.OS === 'web' || !ready) return;
    let cancelIdle: (() => void) | undefined;
    const schedule = () => {
      cancelIdle?.();
      cancelIdle = runWhenIdle(() => void checkRef.current(), 2000);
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
  }, [enabled, ready]);

  // A workout that starts takes the reminder away; it returns when due again.
  React.useEffect(() => {
    if (!activeWorkout || !reminder.current) return;
    dismissNotice(reminder.current.id);
    reminder.current = null;
  }, [Boolean(activeWorkout)]);
  // The bar holds its text, so a language change writes it again.
  React.useEffect(() => {
    const shown = reminder.current;
    if (shown) updateNotice(shown.id, reminderNotice(shown.state));
  }, [t]);

  return null;
}
